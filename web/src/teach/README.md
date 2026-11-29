# web/src/teach: Teach panel (WS3)

Owned by **WS3 Teach panel** (`stream:teach`). In the diagram: the Teach panel; steps T2
(name and capture) and T5 (the variable shows up as a new block).

| Task                               | Issue | Goes here                                          |
| ---------------------------------- | ----- | -------------------------------------------------- |
| WS3-1 Teach panel UI               | #12   | `TeachPanel.tsx`, `TeachPanel.css`, `validate.ts`  |
| WS3-2 New variable becomes a block | #13   | `linkBlocks.ts` (not built yet)                    |

How a student teaches an object:

1. First use: point the robot's camera at the empty room and tap Ready. This is the nothing class.
   It can be skipped when the robot's phone is not connected yet.
2. Type a name. Spaces become underscores (`water bottle` becomes `water_bottle`).
3. Hold the object up to this screen's camera (the laptop or smartboard webcam). An orange box
   appears round what is in the hand.
4. Press and hold the button and turn the object slowly. One picture is saved every 200 ms, aiming
   for 15. Pictures that look the same as the last are skipped.
5. Tap Test it on the robot and put the object in front of the robot. The page switches to the
   robot's camera and shows "Robot sees: water_bottle (100%)" with a blue box.

Teaching uses the screen's webcam because that is where the student stands; the robot recognises
through the phone mounted on it **[suggested]**. A label above the picture says which camera is
showing.

- **Receives:** live frames from both cameras in `../frames/`, and variables, counts and boxes from
  `../vision/`.
- **Sends:** `startCapture(name)`, `stopCapture()`, `captureNothing(frames)` and `clearLabel(name)`
  to the vision module.
- Mounted by the app shell in `../app/App.tsx` at `#/teach`.
- Typing the name of a variable that already exists adds more pictures to it **[suggested]**.
