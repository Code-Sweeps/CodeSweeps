# web/src/frames: camera frames in the tab (WS1)

Owned by **WS1 Phone capture** (`stream:capture`). This is the end of the arrows T3 and R2 inside
the smartboard tab.

| Task                                   | Issue | Goes here                                                                  |
| -------------------------------------- | ----- | -------------------------------------------------------------------------- |
| WS1-2 Relay and the tab's frame client | #7    | `client.ts`, `CameraView.tsx`: `onFrame()` / `latestFrame()` + live canvas |

There are two cameras **[suggested]**:

| Camera                 | File        | Used for                                   | How frames arrive                         |
| ---------------------- | ----------- | ------------------------------------------ | ----------------------------------------- |
| The phone on the robot | `client.ts` | Running, the empty-room step and "Test it" | From the relay, `ws://127.0.0.1:8080/frames` |
| This screen's webcam   | `webcam.ts` | Teaching                                   | `getUserMedia` in the tab, no network     |

- Both give 224 x 224 frames that have been through JPEG at the same quality, so an object looks
  alike to the models on either camera.
- The webcam is only on while a `<CameraView source="webcam"/>` is on screen. Its frames never
  leave the tab, and none is stored.
- `<CameraView/>` shows either camera and draws an `Overlay` (`overlay.ts`) of boxes and points on
  top. The webcam is shown mirrored.
- **Sends:** decoded ImageBitmaps to `../vision/` and to the Teach panel's live view.
