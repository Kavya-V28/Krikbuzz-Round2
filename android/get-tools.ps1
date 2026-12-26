$ErrorActionPreference='Stop'
Set-Location -LiteralPath (Split-Path $PSScriptRoot -Parent)
$tools="$PWD\.runtime\apk-tools"
New-Item -ItemType Directory -Force -Path $tools | Out-Null
$base='https://dl.google.com/dl/android/maven2/com/android/tools'
$files=@{'aapt2.jar'='build/aapt2/8.9.1-12782657/aapt2-8.9.1-12782657-windows.jar';'apksig.jar'='build/apksig/8.9.1/apksig-8.9.1.jar';'r8.jar'='r8/8.9.35/r8-8.9.35.jar'}
foreach($k in $files.Keys){$url=$base+'/'+$files[$k];curl.exe -fsSL --retry 2 $url -o "$tools\$k";if($LASTEXITCODE){throw $k}; $hash=curl.exe -fsSL "$url.sha1"; if($hash -and $hash.Trim() -ne (Get-FileHash "$tools\$k" -Algorithm SHA1).Hash){throw "invalid $k"}}
tar.exe -xf "$tools\aapt2.jar" -C $tools aapt2.exe

curl.exe -fsSL --max-time 120 'https://android.googlesource.com/platform/prebuilts/sdk/+/refs/heads/main/35/public/android.jar?format=TEXT' -o "$tools\framework.b64"
if(!$LASTEXITCODE){[IO.File]::WriteAllBytes("$tools\android.jar",[Convert]::FromBase64String([IO.File]::ReadAllText("$tools\framework.b64")))}
Get-ChildItem $tools |Select-Object Name,Length