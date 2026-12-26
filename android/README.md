# Krikbuzz Live for Android

The locally signed Krikbuzz-Live.apk targets Android 15 and requires Android 8 or newer with an updated Android System WebView. This is a direct installation build. It bundles the mobile interface, connects over HTTPS and WSS, and keeps the last score on the device. The local model and PostgreSQL run on the server. Use Server settings to switch to a trusted replacement Krikbuzz origin if the temporary host expires. Sign in separately on each server. Voice uses the device's speech recognition app and always requires review. Browser push is unavailable in the WebView build.

## Rebuild on Windows

Run npm ci --ignore-scripts from the project root if dependencies are missing. Use JDK 17, Python 3 and the private .runtime/apk-tools directory. On another machine populate that directory with the same pinned artifacts via android/get-tools.ps1. Update DEFAULT in MatchActivity.java for a permanent origin. Increment versionCode for updates.

    powershell.exe -NoProfile -File .\android\build.ps1

The output is Krikbuzz-Live.apk in the project root. The APK download copy in client/dist is temporary and disappears when the regular web client is rebuilt. Do not upload local credentials. Keep the original signing certificate and its private key for updates. The PKCS12 signing store and a Windows user-protected password file are in %LOCALAPPDATA%\Krikbuzz-Android. A new signing identity cannot install updates over the original build.

Check the downloaded APK hash against the release build. Confirm launch, icon, sign-in, navigation, voice review, rotation and offline recovery on Android before general distribution.
