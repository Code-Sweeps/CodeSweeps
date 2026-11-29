# web/src/vision: Vision module (WS2)

Owned by **WS2 Vision module** (`stream:vision`). In the diagram: the Vision module box, with the
Image model, Nearest-example classifier and Saved examples; steps T4 and R3.

| Task               | Issue | Goes here                                                                           |
| ------------------ | ----- | ----------------------------------------------------------------------------------- |
| WS2-1 Image model  | #9    | `embedder.ts`: MobileNet embed + classify; `icons.ts` name → emoji; `usePhoneVision` |
| WS2-2 Classifier   | #10   | `classifier.ts`: nearest-example matching, the nothing class, the threshold         |
| WS2-3 Vision store | #11   | `store.ts`, `index.ts`: one in-memory store for the Teach panel, blocks and runtime |

- **Receives:** ImageBitmap frames from `../frames/` (WS1).
- **Sends:** vision results `{ variable, confidence }` to the runtime (`../runtime/`, WS5), and the
  list of variables to the Teach panel (`../teach/`) and the blocks (`../blocks/`).
- **Live UI:** `usePhoneVision` classifies phone frames and updates the level goal icon (⭐ until a
  mapped classroom object is seen).
- **Rule:** in memory only. Nothing here may use localStorage, IndexedDB or the network (except
  loading the local model files from the laptop).
