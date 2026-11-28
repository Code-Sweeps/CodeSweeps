declare module "js-interpreter" {
  export default class Interpreter {
    constructor(code: string, init?: (interpreter: Interpreter, globalObject: unknown) => void);
    /** Runs until done or paused on an async call. Returns true if paused. */
    run(): boolean;
    step(): boolean;
    setProperty(obj: unknown, name: string, value: unknown): void;
    createNativeFunction(fn: (...args: any[]) => unknown): unknown;
    createAsyncFunction(fn: (...args: any[]) => void): unknown;
  }
}
