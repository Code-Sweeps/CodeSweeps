# web/src/frames: frames from the phone (WS1)

Owned by **WS1 Phone capture** (`stream:capture`). This is the end of the arrows T3 and R2 inside
the smartboard tab.

| Task                                   | Issue | Goes here                                                                  |
| -------------------------------------- | ----- | -------------------------------------------------------------------------- |
| WS1-2 Relay and the tab's frame client | #7    | `client.ts`, `CameraView.tsx`: `onFrame()` / `latestFrame()` + live canvas |

- **Receives:** frame envelopes from the laptop relay on `ws://127.0.0.1:8080/frames` (`relay/`).
- **Sends:** decoded ImageBitmaps to `../vision/` and to the Teach panel's live view.
