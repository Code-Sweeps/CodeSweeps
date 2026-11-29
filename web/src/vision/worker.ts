import { loadMediapipeModels } from "./mediapipe";
import { createHandler, type Request, type Response } from "./protocol";

// The vision worker: the models and the saved examples live here, off the
// page's main thread. See protocol.ts for the messages.

const scope = self as unknown as {
  location: Location;
  onmessage: ((ev: MessageEvent<Request>) => void) | null;
  postMessage(res: Response): void;
};

const modelsUrl = new URL(`${import.meta.env.BASE_URL}models/mediapipe`, scope.location.origin).href;
const handle = createHandler(() => loadMediapipeModels(modelsUrl));

// One request at a time, in the order they arrive.
let queue: Promise<void> = Promise.resolve();
scope.onmessage = (ev) => {
  queue = queue.then(async () => scope.postMessage(await handle(ev.data)));
};
