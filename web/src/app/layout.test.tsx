import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import ViewSwitch from "./ViewSwitch";
import TeachSlot from "./TeachSlot";
import InfoButton from "./InfoButton";
import { Info, Star } from "./icons";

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

describe("InfoButton", () => {
  it("is a small button, with what to do in a dialog that starts closed", () => {
    const html = renderToStaticMarkup(
      <InfoButton icon={Info} label="What to do" title="Level 1: Straight to the star">
        <p>Drive the robot forward to the star.</p>
      </InfoButton>,
    );
    expect(html).toMatch(/<button[^>]*class="info-btn"[^>]*aria-label="What to do"/);
    expect(html).toMatch(/<dialog[^>]*class="info-dialog"/);
    expect(html).not.toMatch(/<dialog[^>]*\bopen\b/);
    expect(html).toMatch(/Level 1: Straight to the star/);
    expect(html).toMatch(/Drive the robot forward to the star\./);
    expect(html).toMatch(/Got it/);
  });

  it("can be a star button, for the bonus", () => {
    const html = renderToStaticMarkup(
      <InfoButton icon={Star} label="Bonus star" tone="star" title="Bonus star">
        <p>Finish the level with 2 blocks or fewer.</p>
      </InfoButton>,
    );
    expect(html).toMatch(/<button[^>]*class="info-btn info-btn-star"[^>]*aria-label="Bonus star"/);
  });
});
