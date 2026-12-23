# Third-party files in this folder

Both are used to cut the person out of a photo, inside the browser. Nothing is sent anywhere.

| File | What | Version | Licence | Copied from (on the build Mac) |
|---|---|---|---|---|
| `mediapipe/vision_bundle.mjs` | MediaPipe Tasks Vision (JavaScript) | 0.10.17 | Apache-2.0 | npm package `@mediapipe/tasks-vision` 0.10.17 (`vision_bundle.mjs`) |
| `mediapipe/wasm/vision_wasm_internal.js`, `.wasm` | MediaPipe Tasks Vision (WebAssembly, SIMD) | 0.10.17 | Apache-2.0 | same package, `wasm/` |
| `mediapipe/wasm/vision_wasm_nosimd_internal.js`, `.wasm` | MediaPipe Tasks Vision (WebAssembly, no SIMD) | 0.10.17 | Apache-2.0 | same package, `wasm/` |
| `selfie_segmenter.tflite` | MediaPipe Selfie Segmenter model (square, 256x256) | as published by Google for MediaPipe Image Segmenter | Apache-2.0 | https://ai.google.dev/edge/mediapipe/solutions/vision/image_segmenter (copy already on the build Mac) |

Copyright Google LLC. Licensed under the Apache License, Version 2.0: see `LICENSE-Apache-2.0.txt` in this folder,
or http://www.apache.org/licenses/LICENSE-2.0 . The files are unchanged copies.
