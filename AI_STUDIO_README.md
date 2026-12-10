# Cover Studio — full project for Google AI Studio

This package contains the complete current project, not only the web editor:

- The React + TypeScript + Vite application is at the project root (`src/`, `public/`, `package.json`). This layout makes the web app easy for Google AI Studio Build to recognize.
- The complete Android WebView application is preserved in `android/` (Gradle files, Kotlin activity, manifest, resources and local assets).
- The GitHub Actions APK workflow is in `.github/workflows/build-apk.yml`.

## Important working rules for AI Studio

1. Treat this as an existing application. Do not recreate it from scratch or replace its architecture.
2. Preserve all existing modes (covers, icons, Dock Bar and cutout), offline operation, local storage, export/import and Android bridge behavior.
3. Make UI and editor changes in the existing React/TypeScript source under `src/` unless a change genuinely requires Android code.
4. Do not remove or rewrite `android/` or `.github/`. Keep the Android project buildable.
5. Do not add cloud APIs, analytics, remote fonts, remote images or network dependencies. The app must remain usable offline.
6. Before editing, inspect the project and report the current structure and proposed changes. Make focused changes and run `npm test`, `npm run lint` and `npm run build` when possible.
7. For slider interaction (E5.7.3), both the settings panel/menu and the sticky pinned workspace/preview remain 100% visible, unblurred, and steady while dragging any slider—do not hide, blur, or dim the panel or workspace. Only the active slider thumb and label header receive a calm accent highlight (`cs-slider-focus-active` / `cs-slider-focus-header`), while `sliderScrollGuard` protects vertical panel scrolling on touch devices before locking horizontal slider movement.

## Web development

```bash
bun install --frozen-lockfile
bun run dev
```

## Android APK

The GitHub Actions workflow builds the web app, copies `dist/` into `android/app/src/main/assets/`, and builds a **signed Release APK** (`:app:assembleRelease`, verified with `apksigner` against the configured repository keystore secrets: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, uploaded as `app-release.apk`). Push to `main` or run **Actions → Build Cover Studio APK → Run workflow**.

The project intentionally does not include `node_modules`, Gradle caches or generated APK outputs. They are recreated during build.
