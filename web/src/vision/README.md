# web/src/vision: Vision module (WS2)

Owned by **WS2 Vision module** (`stream:vision`). In the diagram: the Vision module box, with the
Image model, Nearest-example classifier and Saved examples; steps T4 and R3.

It answers two questions, each about its own camera:

- **Teach (T4), on the screen's webcam:** what is in the student's hand? It boxes that object, and
  saves a feature vector of the box under the variable name.
- **Run (R3), on the phone on the robot:** which taught variable can the robot see, and where? It
  reports `{ variable, confidence }` and a box for each one.

## How it works

Three pretrained models run in a web worker, on files served by the laptop
([public/models/](../../public/models/README.md)):

| Model **[suggested]**        | Job                                                             |
| ---------------------------- | --------------------------------------------------------------- |
| MediaPipe Hand Landmarker    | Finds hands: 21 landmarks each                                  |
| EfficientDet-Lite0           | Draws boxes round things. Its labels are not used               |
| MobileNetV3-Large (embedder) | Turns a crop into a feature vector of 1280 numbers              |

1. **Only what is held.** An object counts as held when at least two fingertips touch its box, one
   of them the thumb or index finger. A shirt, glasses or a poster is never picked: nothing grips
   it. Boxes for people and ties are skipped. If the detector boxes nothing in the hand, the box
   goes round the gripping hand instead. An open, empty hand gives no box.
2. **Turn it slowly.** While Capture is held, one picture is saved every 200 ms. A picture that
   looks the same as a saved one is skipped, so the examples cover different sides. Each picture is
   also saved at low resolution, which is how the object looks from further away.
3. **Nearest examples.** A new crop is compared with every saved vector. The three closest vote. A
   variable wins only if all three agree and the closest is similar enough. The empty room is saved
   as a built-in nothing class, so the robot does not always see something (Risk 3).
4. **Run.** No hand is needed. Each detector box is cropped and compared with the saved examples.
   Variables taught from the box round the hand are also searched for in six fixed windows.

## Files

| File                  | What it does                                                                |
| --------------------- | --------------------------------------------------------------------------- |
| `index.ts`            | The public API (below)                                                      |
| `store.ts`            | The tab's one vision client and worker                                      |
| `client.ts`           | Page side: the frame loop, capture, and who is listening                    |
| `worker.ts`           | Worker entry point                                                          |
| `protocol.ts`         | Messages between the page and the worker                                    |
| `engine.ts`           | Teach and Run logic over the three models                                   |
| `handheld.ts`         | Which box is in the hand; follows it between frames                         |
| `classifier.ts`       | Nearest-example matching, the nothing class, the thresholds                 |
| `mediapipe.ts`        | Loads the real models                                                       |
| `models.ts`           | The `VisionModels` interface, so tests can use fakes                        |
| `overlay.ts`          | Boxes for `<CameraView/>`: orange for Teach, blue for Run                   |
| `hooks.ts`            | `useLabels`, `useVisionView`, `useVisionStatus` for React                   |
| `geometry.ts`         | Box maths                                                                   |
| `handheld.fixtures.ts`| Real hand landmarks and boxes for the tests. Numbers only, no pictures      |

## API

```ts
import { addExample, clearLabel, listLabels, onPrediction } from "../vision";

listLabels(); // [{ name: "water_bottle", count: 15 }]

const off = onPrediction((p) => {
  // { variable: "water_bottle", confidence: 1 }, or { variable: null, confidence: 0 }
});
off(); // the models stop running when nobody listens
```

- `addExample(name, frame)`, `listLabels()`, `clearLabel(name)`, `onPrediction(cb)`: the planning
  doc's contract.
- `captureNothing(frames)`, `clearAll()`, `onLabelsChanged(cb)`: the helpers it implies.
- `vision().startCapture(name)` and `stopCapture()`: hold-to-capture for the Teach panel.
- `useVisionView("teach" | "run")` with `teachOverlay` or `runOverlay`: boxes to draw.

- **Receives:** ImageBitmap frames from `../frames/` (WS1): the webcam for teaching, the phone for
  running. `captureNothing` and `addExample` take whatever frames the caller passes.
- **Sends:** vision results to the runtime (`../runtime/`, WS5), and the list of variables to the
  Teach panel (`../teach/`) and the blocks (`../blocks/`). In a program, "when I see" fires after
  the same variable is reported 3 frames in a row (`STABLE_FRAMES` in `../runtime/runtime.ts`).

## Rules

- **In memory only.** Nothing here may use localStorage, IndexedDB or the network, except loading
  the local model files from the laptop. Frames are read and closed; only feature vectors are kept,
  inside the worker.
- The label `__nothing__` must never reach the block editor.

## Assumptions to confirm

All **[suggested]**. Tune the numbers on the demo floor (WS7-4).

- The three MediaPipe models above, in place of MobileNet on TensorFlow.js and
  `@tensorflow-models/knn-classifier`. `OVERVIEW.md` still names those and needs its own update.
- Teaching on the screen's webcam and running on the phone. `OVERVIEW.md` and the diagram still
  show the phone for both (steps T1 and T3). Two different cameras see colour and detail a little
  differently, so check each new variable with "Test it on the robot".
- The grip rule: two fingertips within 15% of the hand's size, a box at most 6 times the hand's
  area (`GRIP` in `handheld.ts`).
- `K = 3`, `THRESHOLD = 0.7`, `MIN_SIMILARITY = 0.5` (`classifier.ts`).
- Duplicate pictures at similarity 0.95 or more, and the far-away copy at 40% resolution (`TEACH`
  in `engine.ts`).
- Models run on the CPU through WebAssembly, not the GPU. The browser still needs WebGL, because
  MediaPipe reads each frame through it: graphics acceleration must be on in the browser's settings.
  Without it, capture fails with "Cannot read properties of undefined (reading 'activeTexture')".
