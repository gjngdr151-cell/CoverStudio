# Cover Studio

Full offline project: React/TypeScript editor at the repository root and Android WebView wrapper in `android/`.

See [AI_STUDIO_README.md](AI_STUDIO_README.md) for Google AI Studio instructions and project constraints.

## Run the web app

```bash
bun install --frozen-lockfile
bun run dev
```

## Build Android APK

Use the GitHub Actions workflow at `.github/workflows/build-apk.yml` (builds and verifies a signed Release APK using repository keystore secrets).
