// The free play program, kept while the tab is open. A kid who leaves free
// play to teach the robot an object finds their blocks as they left them.
// In memory only: a reload starts from the starter program again.

let saved: object | null = null;

/** Keep the workspace's blocks (as saved by Blockly's serializer). */
export function rememberFreePlay(program: object): void {
  saved = program;
}

/** The blocks the kid left, or null on a first visit. */
export function recallFreePlay(): object | null {
  return saved;
}
