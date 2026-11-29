# Vision model files (WS2)

Offline weights served by the laptop (never from a CDN at runtime).

| Path | What |
| --- | --- |
| `yolov8n/yolov8n.onnx` | YOLOv8n — handheld classroom object boxes |
| `mobilenet_v2_0.5_224/` | Lite MobileNet (optional / legacy) |
| `../ort/` | `onnxruntime-web` wasm binaries |

## Fetch once

```bash
npm run fetch-model
```

That downloads YOLO + MobileNet and copies ORT wasm into `public/ort/` (gitignored).
