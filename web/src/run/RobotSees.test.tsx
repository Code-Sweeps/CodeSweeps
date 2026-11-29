import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import RobotSees from "./RobotSees";
import { seesText, type PredictionSource } from "./robotSeesText";

describe("seesText", () => {
  it("shows the name and a whole-number percentage", () => {
    expect(seesText({ variable: "water_bottle", confidence: 0.874 })).toBe("water_bottle (87%)");
    expect(seesText({ variable: "cup", confidence: 1 })).toBe("cup (100%)");
  });

  it("says nothing when there is no match or no result yet", () => {
    expect(seesText({ variable: null, confidence: 0.4 })).toBe("nothing");
    expect(seesText(null)).toBe("nothing");
  });

  it("keeps odd confidences between 0 and 100%", () => {
    expect(seesText({ variable: "cup", confidence: 1.7 })).toBe("cup (100%)");
    expect(seesText({ variable: "cup", confidence: -0.2 })).toBe("cup (0%)");
    expect(seesText({ variable: "cup", confidence: NaN })).toBe("cup (0%)");
  });
});

describe("RobotSees", () => {
  it("says the camera is off without a vision source", () => {
    expect(renderToStaticMarkup(<RobotSees source={null} />)).toMatch(/Camera is off/);
  });

  it("starts at nothing with a source, before any result arrives", () => {
    const source: PredictionSource = { onPrediction: () => () => {} };
    expect(renderToStaticMarkup(<RobotSees source={source} />)).toMatch(/Robot sees: <strong>nothing<\/strong>/);
  });
});
