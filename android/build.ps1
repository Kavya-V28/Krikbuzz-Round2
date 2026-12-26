$ErrorActionPreference='Stop'
Set-Location -LiteralPath (Split-Path $PSScriptRoot -Parent)
$tools="$PWD\.runtime\apk-tools"
$jdk='C:\Program Files\Java\jdk-17.0.19\bin'
if(!(Test-Path "$jdk\java.exe")){$jdk="$env:JAVA_HOME\bin"}
function Assert-KrikBuild([string]$step){ if($LASTEXITCODE -ne 0){throw "Failed $step"} }
$hashes=@{
'android.jar'='EE568219AA3754977207A8FD849FDBF3A299658DD26DD0907D39CA830587F8AA'
'apksig.jar'='C070ED1394629D74641AA0906F60B2FFA1EE77E6366A1F93437F59717B1AEB89'
'r8.jar'='204B2FC2B0F4E888DC0EF748B58090DEF1BF4185068D36ABBB94841DBC7107A8'
'aapt2.jar'='0F49BA23D1ADAAE58BB074B28D7DE39C8A32F923C9844A743596A12D76E3BCCD'}
foreach($file in $hashes.Keys){
 if((Get-FileHash -LiteralPath "$tools\$file").Hash -ne $hashes[$file]){throw "Check $file"}
}
tar.exe -xf "$tools\aapt2.jar" -C $tools aapt2.exe
Assert-KrikBuild 'unpack'
$dir="$PWD\build\android-"+[guid]::NewGuid().ToString('N')
New-Item -ItemType Directory -Path "$dir\classes","$dir\dex","$dir\assets","$dir\signer" | Out-Null
& "$PWD\node_modules\.bin\vite.cmd" build client --mode android --outDir "$dir\assets\web"
Assert-KrikBuild 'React'
& "$jdk\javac.exe" --release 8 -classpath "$tools\android.jar" -d "$dir\classes" android/MatchActivity.java android/WicketJob.java
Assert-KrikBuild 'Java'
& "$jdk\jar.exe" cf "$dir\classes.jar" -C "$dir\classes" .
Assert-KrikBuild 'classes'
& "$jdk\java.exe" -cp "$tools\r8.jar" com.android.tools.r8.D8 --lib "$tools\android.jar" --min-api 26 --release --output "$dir\dex" "$dir\classes.jar"
Assert-KrikBuild 'D8'
& "$tools\aapt2.exe" compile --dir android/res -o "$dir\resources.zip"
Assert-KrikBuild 'resources'
& "$tools\aapt2.exe" link -I "$tools\android.jar" -o "$dir\unsigned.apk" --manifest android/AndroidManifest.xml "$dir\resources.zip"
Assert-KrikBuild 'link'
python.exe android/pack.py "$dir"
Assert-KrikBuild 'dex packaging'
& "$jdk\javac.exe" -cp "$tools\apksig.jar" -d "$dir\signer" android/Sign.java
Assert-KrikBuild 'signer'
$vault=Join-Path $env:LOCALAPPDATA 'Krikbuzz-Android'
New-Item -ItemType Directory -Force -Path $vault | Out-Null
$store="$vault\release.p12"
$protected="$vault\pass.dpapi"
if(!(Test-Path $protected) -and !(Test-Path $store)){
 $random=New-Object byte[] 40
 [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($random)
 ConvertTo-SecureString -String ([Convert]::ToBase64String($random)) -AsPlainText -Force |ConvertFrom-SecureString|Set-Content -LiteralPath $protected
}
$secure=Get-Content $protected | ConvertTo-SecureString
$credential=New-Object System.Management.Automation.PSCredential('krikbuzz',$secure)
try{
 $env:KRIK_ANDROID_SECRET=$credential.GetNetworkCredential().Password
 if(!(Test-Path $store)){
  & "$jdk\keytool.exe" -genkeypair -alias krikbuzz -keyalg RSA -keysize 3072 -validity 10000 -keystore $store -storetype PKCS12 -storepass:env KRIK_ANDROID_SECRET -keypass:env KRIK_ANDROID_SECRET -dname "CN=Krikbuzz Live"
  Assert-KrikBuild 'generate signing key'
 }
 & "$jdk\java.exe" -classpath "$dir\signer;$tools\apksig.jar" Sign $store "$dir\unsigned.apk" "$dir\signed.apk"
 Assert-KrikBuild 'signature verification'
}finally{$env:KRIK_ANDROID_SECRET=$null}
Copy-Item -LiteralPath "$dir\signed.apk" -Destination "$PWD\Krikbuzz-Live.apk" -Force
& "$tools\aapt2.exe" dump badging Krikbuzz-Live.apk | Select-String 'package:|launchable|application-label|sdkVersion|uses-permission'
Assert-KrikBuild 'manifest verification'
(Get-FileHash .\Krikbuzz-Live.apk).Hash
