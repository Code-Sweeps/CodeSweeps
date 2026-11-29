# recorder: run records (#59)

A small Go server on the laptop. While a program runs, the smartboard app sends a **run record**
over WebSocket for each thing the robot does. The recorder keeps the latest runs **in memory only**
and serves them back as JSON. The follow-up, rewinding to a checkpoint, is #60.

## Run

Needs Go 1.23 or newer.

```bash
cd recorder
go run .                 # ws://127.0.0.1:8090/runs
go test ./...
```

Flags: `-addr` (loopback only, default `127.0.0.1:8090`), `-keep` (runs kept, default 20),
`-max-records` (per run, default 5000).

The app works the same without the recorder: it drops records quietly and retries every 3 s.

## Endpoints

| Request | What |
| --- | --- |
| `GET /runs` (WebSocket) | The app sends records here |
| `GET /runs` | Kept runs, newest first: id, level, target, status, checkpoints reached, record count |
| `GET /runs/<id>` | One run with all its records |

## Records

Every record has `type`, `run` (run id), `seq` (order in the run) and `t` (ms since Run). Sent by
`web/src/levels/runRecorder.ts`.

| type | Extra fields | When |
| --- | --- | --- |
| `run_start` | `level` (id or null), `target` (`sim` / `real`), `checkpoints` ([[x, y] mm]) | Run pressed |
| `block` | `from`, `to` (block ids), `kind` (block type), `args` (input values) | The running block changes |
| `move_end` | `block`, `kind` (`forward`, `backward`, `turn_left`, `turn_right`), `wantMm`, `gotMm`, `result` (`on_target`, `short`, `past`), `reason` (`done`, `bump`, `stop`, `lost`) | A move or turn ends |
| `checkpoint` | `index` (1 = first corner after the start), `pose` ({x, y, heading}), `distanceMm` | The robot first comes within the level's tolerance of a corner, in order |
| `sees` | `variable` (or null), `confidence` (0 to 1) | Vision result, once the vision module exists |
| `run_end` | `status` (`finished`, `stopped`, `error`, `off_track`), `reached` (checkpoint indexes) | The run ends |

`wantMm` and `gotMm` are average wheel travel from the encoders. A move is on target within 2 cm or
10% of the move, whichever is larger **[suggested]**.

## Rules

- **In memory only.** Nothing is written to disk; restarting forgets every run.
- **No images.** Unknown fields are rejected, so frames can't be slipped into a record.
- **Loopback only.** It refuses to listen on an address other devices can reach, and only pages
  from `http://localhost` or `http://127.0.0.1` may open the WebSocket.
