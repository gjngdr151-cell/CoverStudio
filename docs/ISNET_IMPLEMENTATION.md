# Local IS-Net cutout engine

This is an isolated implementation track for the Android-only "Вырезать объект" workflow.

## Baseline and rollback

- Baseline commit: `01fcde7b8cc47685d508f4ad93a4d201fb7c960f`
- Rollback branch: `rollback/pre-local-cutout-ai-2026-12-10`
- Experimental branch: `feature/local-isnet-cutout-ai`

## Model

- Model: IS-Net (DIS), general-use variant.
- ONNX file: `isnet-general-use.fp16w.onnx`.
- Input: `input_image`, RGB float tensor [1, 3, 1024, 1024], normalized as (pixel / 255 - 0.5).
- Primary mask output: `output_image`, [1, 1, 1024, 1024].
- Stored FP16 weights are cast to FP32 for inference; this is not INT8 quantization.
- Pinned source commit: `aruiki/stemstudio-isnet-onnx@992ec4c5c04ed607b83d6abe7060f2a0820a627f`.
- Expected Git blob SHA-1: `6240c9da2be90046f797bb2227a82b41aa2f507b`.

## Runtime design

- Android ONNX Runtime 1.19.2 is bundled in the APK; this version is selected to preserve the app's minSdk 23 compatibility.
- The model is bundled in Android assets and copied to app-private storage only when first needed.
- The model runs locally on-device; the app does not request INTERNET permission and does not upload source images.
- The AI path is exposed only inside the existing cutout modal. Existing manual tools remain available as fallback.
- Inference must run off the UI thread, report progress/errors, and never block the WebView main thread.
- The source image and editable alpha mask remain in the existing cutout editor; AI produces a mask, not a flattened replacement image.

## Acceptance checks

1. Verify model download against the pinned Git object hash during CI.
2. Verify APK builds with the model asset and ONNX Runtime dependency.
3. Add deterministic tests for mask post-processing, alpha preservation, and failure fallback.
4. Verify Android bridge availability and callback behavior.
5. On Honor X8b, measure cold model load, inference duration, peak memory, and thermal behavior.
6. Compare outputs on logos, isolated objects, transparent PNGs, fine hair/fur, thin gaps, and multiple-object scenes.
7. Do not merge into `main` until the model and UI have been tested on-device and the user accepts the result.

## Licensing

See `THIRD_PARTY_NOTICES.md` and `LICENSES/IS-NET-APACHE-2.0.txt`.
