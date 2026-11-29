# Vision model files (WS2)

The models are served by the laptop, never loaded from a CDN, so the kit works with no internet and
no frame leaves the browser.

| Path                                  | What                                               | Size    |
| ------------------------------------- | -------------------------------------------------- | ------- |
| `mediapipe/hand_landmarker.task`      | Hand Landmarker: the hand holding the object       | 7.8 MB  |
| `mediapipe/efficientdet_lite0.tflite` | EfficientDet-Lite0: boxes round things             | 7.3 MB  |
| `mediapipe/mobilenet_v3_large.tflite` | MobileNetV3-Large embedder: crop to feature vector | 10.9 MB |
| `mediapipe/wasm/`                     | The MediaPipe WebAssembly runtime                  | 11 MB   |

All three models are published by Google under the Apache 2.0 licence.

## Fetch once

```bash
npm run fetch-model
```

It downloads pinned versions, checks each file's SHA-256, and copies the runtime out of
`node_modules`. The files are gitignored. Run it again after updating `@mediapipe/tasks-vision`.
