// GitHub's private port proxy terminates TLS. The demo still listens on
// loopback. Never derive the accepted external origin from forwarded headers.
export function codespaceOrigins(env) {
  if (env.CODESPACES !== 'true' || !/^[a-z0-9][a-z0-9-]{0,54}[a-z0-9]$/.test(env.CODESPACE_NAME ?? '') ||
      env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN !== 'app.github.dev')
    throw Error('Expected GitHub Codespaces private forwarding');
  const origin = port => {
    if (port !== 53400 && port !== 53402) throw Error('Unexpected preview port');
    return 'https://' + env.CODESPACE_NAME + '-' + port + '.app.github.dev';
  };
  function prepare(req, port) {
    const expected = origin(port);
    const local = '127.0.0.1:' + port;
    const h = req.headers;
    if (![expected.slice(8), local, 'localhost:' + port].includes(h.host)) return false;
    if (!/^\/(?![\/\\])/.test(req.url) || req.url.includes('\\')) return false;
    if (h['sec-fetch-site'] && !['none', 'same-origin'].includes(h['sec-fetch-site']) &&
        (req.method !== 'GET' || h.upgrade)) return false;
    if (h.origin !== undefined || req.method === 'POST' || h.upgrade) {
      if (h.origin !== expected) return false;
      h.origin = 'http://' + local;
    }
    // Present the existing registered loopback pair to the in-process simulator.
    h.host = local;
    return true;
  }
  return Object.freeze({origin, prepare});
}
