# MobileNet model files (WS2-1)

Offline **lite** MobileNet v2 (alpha **0.5**, 224) for classroom recognition.
Served as `/models/mobilenet_v2_0.5_224/…`. The app soft-maxes only over a fixed
classroom ImageNet id list (bottles, cup, book, backpack, pens, …).

## Fetch once

```bash
npm run fetch-model
```

That downloads into `mobilenet_v2_0.5_224/` (gitignored). The kit must not load
the model from a CDN at runtime.
