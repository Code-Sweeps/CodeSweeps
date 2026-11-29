declare module "onnxruntime-web" {
  export namespace Tensor {
    // minimal surface used by yolo.ts
  }
  export class Tensor {
    constructor(type: string, data: Float32Array, dims: number[]);
    readonly data: Float32Array;
    readonly dims: readonly number[];
  }
  export class InferenceSession {
    static create(
      path: string,
      options?: {
        executionProviders?: string[];
        graphOptimizationLevel?: string;
      },
    ): Promise<InferenceSession>;
    run(feeds: Record<string, Tensor>): Promise<Record<string, Tensor>>;
  }
  export const env: {
    wasm: { wasmPaths: string };
  };
}
