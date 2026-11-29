import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import ViewSwitch from "./ViewSwitch";
import TeachSlot from "./TeachSlot";

// No DOM library in this project, so these check the server-rendered markup.
// Switching views in the browser (program kept, Blockly resized) is checked by
// hand; see the PR.

describe("ViewSwitch", () => {
  it("shows Code and Train, with the current one chosen", () => {
    const html = renderToStaticMarkup(<ViewSwitch view="code" onChange={() => {}} />);
    expect(html).toMatch(/role="radiogroup"/);
    expect(html).toMatch(/aria-checked="true" class="on"><svg[^>]*>.*?<\/svg> Code/);
    expect(html).toMatch(/aria-checked="false" class=""><svg[^>]*>.*?<\/svg> Train/);
  });

  it("marks Train when it is chosen", () => {
    const html = renderToStaticMarkup(<ViewSwitch view="teach" onChange={() => {}} />);
    expect(html).toMatch(/aria-checked="true" class="on"><svg[^>]*>.*?<\/svg> Train/);
  });
});

describe("TeachSlot", () => {
  it("holds the Train panel: a camera, and what Train mode is for", () => {
    const html = renderToStaticMarkup(<TeachSlot onBack={() => {}} />);
    expect(html).toMatch(/aria-label="Train the robot"/);
    expect(html).toMatch(/aria-label="Live phone camera"/);
    expect(html).toMatch(/Train the robot to see an object/);
    expect(html).toMatch(/Back to coding/);
  });
});
