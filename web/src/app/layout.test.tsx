import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import ViewSwitch from "./ViewSwitch";
import TeachSlot from "./TeachSlot";

// No DOM library in this project, so these check the server-rendered markup.
// Switching views in the browser (program kept, Blockly resized) is checked by
// hand; see the PR.

describe("ViewSwitch", () => {
  it("shows Code and Teach, with the current one chosen", () => {
    const html = renderToStaticMarkup(<ViewSwitch view="code" onChange={() => {}} />);
    expect(html).toMatch(/role="radiogroup"/);
    expect(html).toMatch(/aria-checked="true" class="on">🧩 Code/);
    expect(html).toMatch(/aria-checked="false" class="">👁 Teach/);
  });

  it("marks Teach when it is chosen", () => {
    const html = renderToStaticMarkup(<ViewSwitch view="teach" onChange={() => {}} />);
    expect(html).toMatch(/aria-checked="true" class="on">👁 Teach/);
  });
});

describe("TeachSlot", () => {
  it("holds the Teach panel: a camera, and what Teach mode is for", () => {
    const html = renderToStaticMarkup(<TeachSlot onBack={() => {}} />);
    expect(html).toMatch(/aria-label="Teach the robot"/);
    expect(html).toMatch(/aria-label="Live phone camera"/);
    expect(html).toMatch(/Teach the robot an object/);
    expect(html).toMatch(/Back to coding/);
  });
});
