# MobileNet model files (WS2-1)

Offline MobileNet v2 (alpha 1.0, 224) weights for the vision embedder. Served by
Vite from this folder as `/models/mobilenet_v2_1.0_224/…`.

## Fetch once

```bash
npm run fetch-model
```

That downloads into `mobilenet_v2_1.0_224/` (gitignored). The kit must not load
the model from a CDN at runtime.
