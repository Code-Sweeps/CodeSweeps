# web/src/teach: Teach panel (WS3)

Owned by **WS3 Teach panel** (`stream:teach`). In the diagram: the Teach panel; steps T2
(name and capture) and T5 (the variable shows up as a new block).

| Task                               | Issue | Goes here                       |
| ---------------------------------- | ----- | ------------------------------- |
| WS3-1 Teach panel UI               | #12   | `TeachPanel.tsx`, `validate.ts` |
| WS3-2 New variable becomes a block | #13   | `linkBlocks.ts`                 |

- **Receives:** live frames from `../frames/`, and variables and counts from `../vision/`.
- **Sends:** `teach(name)` and `forget(name)` to the vision store, and refreshes the variable
  dropdown in `../blocks/`.
- Mounted by the app shell: replace the placeholder in `../app/TeachSlot.tsx` (Teach mode, free play only).
