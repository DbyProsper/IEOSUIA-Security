# PREPARED ONLY. Acquisition execution HOLD pending separately reconciled admission.
# Author: Security lead chat 01a1e917-3e17-79a3-bee4-3cf78d949a5a.
# This source is not an authorization receipt. No extraction or executable invocation.
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$root = 'C:\IEOSUIA\GitHub\IEOSUIA Security'
$leaf = Join-Path $root '.artifacts\public-acquisition\node24-24.22.3-one-shot-v1'
$url = 'https://nodejs.org/dist/v24.22.3/node-v24.22.3-win-x64.zip'
$expected = 'e612af99f626ab415ea225af6bce5c971feb448cb5cae250bb1c3fa50c5f7d9f'
$cap = 67108864
$watch = [Diagnostics.Stopwatch]::StartNew()
$receipt = [ordered]@{
 schemaVersion=1; project='SECURITY_OS'; authorChat='01a1e917-3e17-79a3-bee4-3cf78d949a5a'
 url=$url; expectedSha256=$expected; maxBytes=$cap; wallSeconds=120
 startedAt=[DateTime]::UtcNow.ToString('o'); requestCount=0; httpStatus=$null
 headerContentLength=$null; bytes=0; sha256=$null; outcome='NOT_STARTED'
 terminalConfirmed=$false; error=$null; redirectLocation=$null; extracted=$false; executed=$false
}
$client=$null; $handler=$null; $response=$null; $stream=$null; $file=$null; $cancel=$null
$ownedLeaf=$false; $partial=$null; $receiptPath=$null; $failure=$null
try {
 $rootFull=[IO.Path]::GetFullPath($root).TrimEnd('\')
 $leafFull=[IO.Path]::GetFullPath($leaf)
 if(-not $leafFull.StartsWith($rootFull+'\',[StringComparison]::OrdinalIgnoreCase)){throw 'Leaf outside exact workspace'}
 # Verify every existing ancestor is a real directory, not a reparse route.
 $walk=$leafFull
 while($walk -and $walk.Length -ge $rootFull.Length){
  if(Test-Path -LiteralPath $walk){
   $item=Get-Item -LiteralPath $walk -Force
   if(-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Non-directory/reparse ancestor refused'}
  }
  if($walk -eq $rootFull){break}; $walk=[IO.Path]::GetDirectoryName($walk)
 }
 if(Test-Path -LiteralPath $leafFull){throw 'Fresh leaf required; existing attempts never retried/overwritten'}
 $parent=[IO.Path]::GetDirectoryName($leafFull)
 [IO.Directory]::CreateDirectory($parent)|Out-Null
 # Exclusive marker creation establishes one-shot leaf ownership; no recursive cleanup.
 [IO.Directory]::CreateDirectory($leafFull)|Out-Null
 $claim=[IO.File]::Open((Join-Path $leafFull 'attempt.claim'),[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
 $claim.Dispose(); $ownedLeaf=$true
 $partial=Join-Path $leafFull 'node-v24.22.3-win-x64.zip.partial'
 $target=Join-Path $leafFull 'node-v24.22.3-win-x64.zip'
 $receiptPath=Join-Path $leafFull 'terminal-receipt.json'
 $receipt.helperSha256=(Get-FileHash -LiteralPath $PSCommandPath -Algorithm SHA256).Hash.ToLowerInvariant()
 $receipt.leaf=$leafFull; $receipt.partialPath=$partial; $receipt.finalPath=$target
 $receipt.outcome='STARTING'; $receipt|ConvertTo-Json -Depth 8|Set-Content -LiteralPath $receiptPath -Encoding utf8NoBOM
 if($watch.Elapsed.TotalSeconds -ge 120){throw 'Wall limit expired before GET'}
 $cancel=[Threading.CancellationTokenSource]::new([TimeSpan]::FromSeconds(120-$watch.Elapsed.TotalSeconds))
 $handler=[Net.Http.HttpClientHandler]::new()
 $handler.AllowAutoRedirect=$false; $handler.UseCookies=$false
 $handler.UseDefaultCredentials=$false; $handler.Credentials=$null
 $handler.DefaultProxyCredentials=$null; $handler.PreAuthenticate=$false
 $handler.AutomaticDecompression=[Net.DecompressionMethods]::None
 $client=[Net.Http.HttpClient]::new($handler); $client.Timeout=[TimeSpan]::FromSeconds(120)
 # No private/auth/cookie headers; no retries, resolver, shell or child process.
 $receipt.requestCount=1
 $response=$client.GetAsync($url,[Net.Http.HttpCompletionOption]::ResponseHeadersRead,$cancel.Token).GetAwaiter().GetResult()
 $receipt.httpStatus=[int]$response.StatusCode
 if($response.Headers.Location){$receipt.redirectLocation=$response.Headers.Location.ToString()}
 $receipt.headerContentLength=$response.Content.Headers.ContentLength
 if($receipt.httpStatus -ne 200){throw ('HTTP '+$receipt.httpStatus+'; redirects refused')}
 if($receipt.headerContentLength -gt $cap){throw 'Declared body exceeds64MiB'}
 $file=[IO.File]::Open($partial,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
 $stream=$response.Content.ReadAsStreamAsync().GetAwaiter().GetResult()
 $buffer=[byte[]]::new(65536)
 while(($n=$stream.ReadAsync($buffer,0,$buffer.Length,$cancel.Token).GetAwaiter().GetResult()) -gt 0){
  if($receipt.bytes+$n -gt $cap){throw 'Stream exceeds64MiB; retained partial is not valid artifact'}
  $file.Write($buffer,0,$n); $receipt.bytes+=$n
 }
 $file.Flush();$file.Dispose();$file=$null
 if($receipt.headerContentLength -ne $null -and $receipt.bytes -ne $receipt.headerContentLength){throw 'Body length mismatch'}
 $receipt.sha256=(Get-FileHash -LiteralPath $partial -Algorithm SHA256).Hash.ToLowerInvariant()
 if($receipt.sha256 -ne $expected){throw 'SHA256 mismatch; retain partial'}
 if($watch.Elapsed.TotalSeconds -gt 120){throw 'Wall limit exceeded; no verified publication'}
 [IO.File]::Move($partial,$target) # No overwrite; opaque ZIP bytes only.
 $receipt.outcome='ACQUIRED_CHECKSUM_MATCH_ONLY'
} catch {
 $failure=$_.Exception.Message; $receipt.error=$failure; $receipt.outcome='FAILED'
} finally {
 if($file){$file.Dispose()};if($stream){$stream.Dispose()};if($response){$response.Dispose()}
 if($client){$client.Dispose()};if($handler){$handler.Dispose()};if($cancel){$cancel.Dispose()}
 if($ownedLeaf -and $partial -and (Test-Path -LiteralPath $partial)){
  $receipt.bytes=(Get-Item -LiteralPath $partial).Length
  $receipt.sha256=(Get-FileHash -LiteralPath $partial -Algorithm SHA256).Hash.ToLowerInvariant()
  $receipt.partialPreserved=$true
 }
 $receipt.completedAt=[DateTime]::UtcNow.ToString('o');$receipt.elapsedSeconds=$watch.Elapsed.TotalSeconds
 $receipt.terminalConfirmed=$true
 $receipt.signatureVerified=$false; $receipt.runtimeCompatibilityProven=$false
 if($ownedLeaf){$receipt|ConvertTo-Json -Depth 8|Set-Content -LiteralPath $receiptPath -Encoding utf8NoBOM}
 # Pre-leaf refusal returns terminal evidence to caller without changing old evidence.
 $receipt|ConvertTo-Json -Depth 8
}
if($failure){exit 1}
