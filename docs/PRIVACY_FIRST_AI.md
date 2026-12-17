# Privacy-first optional AI

No end-user account, name, email, phone, address, geolocation, analytics profile or project history is requested or sent. The app transmits only a chosen image and fixed operation after explicit consent.

## Deployment gate
- Deploy this Worker in a Cloudflare account with Workers AI enabled and bind AI.
- Set ALLOWED_ORIGIN to the exact production app/WebView origin after verifying it.
- Configure the provider account to disable paid overages. Verify requests stop at the free allowance; no paid fallback is implemented.
- Verify provider retention, logging, region and free-tier terms. This Worker does not intentionally persist request data, but provider processing terms still apply.
- Set VITE_COVER_STUDIO_AI_ENDPOINT at build time. Never place API tokens in the APK.

Models: @cf/bria/rmbg-1.4 (background removal) and @cf/real-esrgan-x4-plus (upscaling).

Until the Worker is deployed and free-only billing and origin settings are verified, the UI stays disabled and sends no images. A free quota is provider-controlled and cannot be guaranteed by the APK alone.
