import { afterEach, describe, expect, it, vi } from "vitest";
import { decodeFrameEnvelope, latestFrame } from "./client";

const tinyJpeg =
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAn/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIQAxAAAAGcP//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAQUCf//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQMBAT8Bf//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQIBAT8Bf//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEABj8Cf//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAT8hf//Z";

describe("decodeFrameEnvelope", () => {
  afterEach(() => {
    latestFrame()?.close();
    vi.unstubAllGlobals();
  });

  it("decodes a fixture envelope into a 224 x 224 ImageBitmap", async () => {
    const close = vi.fn();
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => ({ width: 224, height: 224, close }) as unknown as ImageBitmap),
    );

    const bitmap = await decodeFrameEnvelope(
      JSON.stringify({ type: "frame", seq: 1, t: 0, w: 224, h: 224, jpeg: tinyJpeg }),
    );

    expect(bitmap.width).toBe(224);
    expect(bitmap.height).toBe(224);
    expect(latestFrame()).toBe(bitmap);
  });
});
