# Portable local server, no Windows service. Run from PowerShell 7 on DELL.
param([switch]$Initialize,[switch]$Check,[switch]$Test,[switch]$StopDatabase,[switch]$Migrate)
$ErrorActionPreference='Stop'
if ($Migrate -and ($Initialize -or $Test -or $StopDatabase)) { throw 'Use -Migrate alone or with -Check.' }
$originalLocation=Get-Location
try {
Set-Location (Join-Path $PSScriptRoot '..\..')
$node=(Resolve-Path '.local\node-v22.20.0-win-x64\node.exe').Path
if ((Get-FileHash -LiteralPath $node).Hash -ne 'fdddbf4581e046b8102815d56208d6a248950bb554570b81519a8a5dacfee95d') {
  throw 'Unexpected Node executable. Check the portable Node 22.20.0 package.'
}
if (!(Test-Path 'backend\node_modules\mariadb\package.json') -or
    (Get-Content 'backend\node_modules\mariadb\package.json' -Raw | ConvertFrom-Json).version -ne '3.5.5') {
  throw 'Install the locked MariaDB connector before launching the database.'
}
$base=(Resolve-Path '.local\mariadb-11.4.14-winx64').Path
$homeDir=Join-Path (Get-Location) '.local\mariadb-preview'
$data=Join-Path $homeDir 'data'
$port=53406
function New-PreviewSecret {
  $buf=New-Object byte[] 32
  $rng=[Security.Cryptography.RandomNumberGenerator]::Create()
  try { $rng.GetBytes($buf) } finally { $rng.Dispose() }
  return [BitConverter]::ToString($buf).Replace('-','')
}
function Read-PreviewSecret($name) {
  $secure=Get-Content -LiteralPath "$homeDir\$name.key" | ConvertTo-SecureString
  return [Net.NetworkCredential]::new('', $secure).Password
}
function Test-PreviewPort {
  $client=[Net.Sockets.TcpClient]::new()
  try { return $client.ConnectAsync('127.0.0.1',$port).Wait(400) -and $client.Connected }
  catch { return $false }
  finally { $client.Dispose() }
}
if ($Initialize) {
  if ((Test-Path $homeDir) -or (Test-PreviewPort)) { throw 'Existing storage or occupied database port. Initialization refused.' }
  New-Item -ItemType Directory -Path $homeDir | Out-Null
  $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
  & icacls.exe $homeDir /inheritance:r /grant:r "*$($sid):(OI)(CI)F" | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Cannot protect local database directory.' }
  foreach ($name in 'root','dell','check') {
    New-PreviewSecret | ConvertTo-SecureString -AsPlainText -Force | ConvertFrom-SecureString | Set-Content -LiteralPath "$homeDir\$name.key"
  }
  $temporary=New-PreviewSecret
  & "$base\bin\mariadb-install-db.exe" "--datadir=$data" "--port=$port" "--password=$temporary" --silent | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Portable database initialization failed.' }
}
if (!(Test-Path "$data\mysql")) { throw 'Initialize a new preview first.' }
if (!(Test-PreviewPort)) {
  if ($StopDatabase) { return }
  $options=@('--no-defaults',"--basedir=`"$base`"","--datadir=`"$data`"",'--bind-address=127.0.0.1',
    "--port=$port",'--skip-name-resolve','--local-infile=0','--innodb-buffer-pool-size=64M','--console')
  $db=Start-Process -FilePath "$base\bin\mariadbd.exe" -WorkingDirectory $homeDir -WindowStyle Hidden -ArgumentList $options -PassThru -RedirectStandardError "$homeDir\db.log"
  $db.Id | Set-Content -LiteralPath "$homeDir\server.pid"
  for ($i=0; $i -lt 180 -and !$db.HasExited -and !(Test-PreviewPort); $i++) { Start-Sleep -Milliseconds 250 }
}
$serverId=[int](Get-Content -LiteralPath "$homeDir\server.pid")
$running=Get-Process -Id $serverId
if ($running.Path -ne "$base\bin\mariadbd.exe" -or !(Test-PreviewPort) -or
    !(& netstat.exe -ano -p TCP | Select-String "^\s*TCP\s+127\.0\.0\.1:$port\s+\S+\s+LISTENING\s+$serverId\s*$")) {
  throw 'Cannot confirm the private MariaDB listener. Check db.log.'
}
function Initialize-PreviewVault($target) {
  $path=Join-Path $homeDir "vault-$target.key"
  if (!(Test-Path -LiteralPath $path)) {
    $protected=New-PreviewSecret | ConvertTo-SecureString -AsPlainText -Force | ConvertFrom-SecureString
    $stream=[IO.File]::Open($path,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
    try {
      $bytes=[Text.Encoding]::ASCII.GetBytes($protected)
      $stream.Write($bytes,0,$bytes.Length)
    } finally { $stream.Dispose() }
  }
}
if ($Initialize) {
  Initialize-PreviewVault dell
  Initialize-PreviewVault check
  @{temporary=$temporary;root=Read-PreviewSecret root;check=Read-PreviewSecret check;dell=Read-PreviewSecret dell} |
    ConvertTo-Json -Compress | & $node backend/scripts/mariadb-admin.mjs init
  if ($LASTEXITCODE -ne 0) { throw 'Database setup stopped. Preserve this directory for review.' }
  return
}
if ($Migrate) {
  $target=if ($Check) { 'check' } else { 'dell' }
  Initialize-PreviewVault $target
  @{root=Read-PreviewSecret root} | ConvertTo-Json -Compress | & $node backend/scripts/mariadb-admin.mjs migrate $target
  if ($LASTEXITCODE -ne 0) { throw 'Migration stopped. Close the selected preview and check its schema.' }
  return
}
if ($StopDatabase) {
  @{root=Read-PreviewSecret root} | ConvertTo-Json -Compress | & $node backend/scripts/mariadb-admin.mjs stop
  if ($LASTEXITCODE -ne 0) { throw 'Could not stop database.' }
  if (!$running.WaitForExit(30000)) { throw 'Database shutdown is still pending.' }
  return
}
$mode=if ($Check -or $Test) { 'check' } else { 'dell' }
$script=if ($Test) { 'mariadb-integration' } else { 'mariadb-demo' }
@{password=Read-PreviewSecret $mode;vault=Read-PreviewSecret "vault-$mode"} | ConvertTo-Json -Compress | & $node "backend/scripts/$script.mjs" $mode
if ($LASTEXITCODE -ne 0) { throw 'MariaDB preview stopped.' }
} finally { Set-Location -LiteralPath $originalLocation.Path }
