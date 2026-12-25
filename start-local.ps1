$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
function Test-KrikPort([int]$Port) {
  $client=New-Object Net.Sockets.TcpClient
  try { $client.Connect('127.0.0.1',$Port); return $true } catch {return $false} finally {$client.Dispose()}
}
if(!(Test-KrikPort 55437)){
  Start-Process -WindowStyle Hidden -FilePath "$PWD\.runtime\node_modules\@embedded-postgres\windows-x64\native\bin\postgres.exe" -ArgumentList '-D .runtime/pgdata -h 127.0.0.1 -p 55437' -RedirectStandardError "$PWD\.runtime\postgres-start.log"
}
if(!(Test-KrikPort 56387)){
  Start-Process -WindowStyle Hidden -FilePath "$PWD\.runtime\redistools\tools\redis-server.exe" -ArgumentList '--bind 127.0.0.1 --port 56387 --dir .runtime' -RedirectStandardOutput "$PWD\.runtime\redis-start.log"
}
Start-Sleep -Seconds 2
if(Test-KrikPort 3100){
  $health=Invoke-RestMethod http://127.0.0.1:3100/api/health
  if($health.status -eq 'ok'){Write-Output 'Already running at http://127.0.0.1:3100';return}
  throw 'Port 3100 is occupied'
}
Write-Output 'Opening server on http://127.0.0.1:3100'
npm.cmd start