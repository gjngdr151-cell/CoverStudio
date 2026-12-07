# Cover Studio — Android Offline

The editor is bundled locally in `app/src/main/assets/index.html`.
Google Fonts requests, the AI Studio helper script, and service-worker registration are removed.
The Android manifest intentionally does not request the INTERNET permission.

## Build
Run **Build Cover Studio APK** in GitHub Actions (`.github/workflows/build-apk.yml`), which executes `gradle -p android :app:assembleRelease` using repository signing secrets and publishes `app-release.apk`.

For local signed release builds, create an untracked `keystore.properties` file (`storeFile`, `storePassword`, `keyAlias`, `keyPassword`) or pass `ANDROID_KEYSTORE_*` environment variables, then run `gradle -p android :app:assembleRelease`. Debug builds remain available via `:app:assembleDebug`.

## Device checks required
1. Launch in airplane mode.
2. Import one photo and several photos.
3. Edit, close, and reopen to verify saved projects.
4. Export PNG/JPEG/WebP and ZIP and confirm files appear in Downloads.
5. Test high-resolution exports on the target phone.

This is an initial packaging pass, not yet a device-verified release.
