#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
[[ "${CODESPACES:-}" == true && "$(id -un)" == node && "$PWD" == /workspaces/* ]] || {
  echo 'Run only in the Security Codespace.' >&2
  exit 1
}
umask 077
state="$PWD/.local/codespace"
mkdir -p "$state"
chmod 700 "$state"
exec 9>"$state/start.lock"
flock -n 9 || { echo 'Startup already in progress.' >&2; exit 1; }
socket="$state/db.sock"
db_ready() {
  mariadb --no-defaults --protocol=socket --socket="$socket" --user=node -Nse 'SELECT 1' >/dev/null 2>&1
}
if [[ ! -d "$state/data" ]]; then
  [[ ! -e "$state/keys.json" ]] || { echo 'Missing database. Preserve the keys for recovery.' >&2; exit 1; }
  mariadb-install-db --no-defaults --datadir="$state/data" --auth-root-authentication-method=socket \
    --auth-root-socket-user=node --skip-test-db >"$state/install.log" 2>&1
fi
if ! db_ready; then
  nohup /usr/sbin/mariadbd --no-defaults --datadir="$state/data" --socket="$socket" \
    --pid-file="$state/db.pid" --skip-networking --local-infile=0 --innodb-buffer-pool-size=128M \
    9>&- </dev/null >>"$state/db.log" 2>&1 &
  dbpid=$!
  for i in {1..90}; do
    if db_ready; then break; fi
    kill -0 "$dbpid" 2>/dev/null || break
    sleep 1
  done
  db_ready || { echo 'MariaDB startup failed. See .local/codespace/db.log.' >&2; exit 1; }
fi
# The web process holds this second lock until exit. Reattaching cannot start a second writer.
exec 8>"$state/web.lock"
flock -n 8 || { echo 'Security preview is already running.'; exit 0; }
nohup node backend/scripts/codespace-preview.mjs 9>&- </dev/null >>"$state/web.log" 2>&1 &
webpid=$!
for i in {1..60}; do
  kill -0 "$webpid" 2>/dev/null || break
  if curl --silent --fail --noproxy '*' http://127.0.0.1:53400/ >/dev/null &&
     curl --silent --fail --noproxy '*' http://127.0.0.1:53402/ >/dev/null; then
    echo "Open the private Security workspace at https://${CODESPACE_NAME}-53400.app.github.dev/"
    exit 0
  fi
  sleep 1
done
echo 'Security preview startup failed. See .local/codespace/web.log.' >&2
exit 1
