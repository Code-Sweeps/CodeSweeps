import { describe, expect, it } from "vitest";
import { recallFreePlay, rememberFreePlay } from "./freePlay";

describe("free play program", () => {
  it("has nothing to bring back at first", () => {
    expect(recallFreePlay()).toBeNull();
  });

  it("brings back the program the kid left, such as after teaching the robot an object", () => {
    const program = { blocks: { languageVersion: 0, blocks: [{ type: "when_run" }] } };
    rememberFreePlay(program);
    expect(recallFreePlay()).toEqual(program);
  });
});
