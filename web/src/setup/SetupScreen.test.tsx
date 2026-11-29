import { afterEach, describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import SetupScreen from "./SetupScreen";
import { getTarget, normaliseUrl, setTarget } from "../app/robotSession";

// No DOM library in this project, so this checks the server-rendered markup
// and the shared target; clicking through it is checked in the browser.

afterEach(() => setTarget("sim"));

describe("robot target", () => {
  it("starts on the simulator", () => {
    expect(getTarget()).toBe("sim");
  });

  it("follows the teacher's choice", () => {
    setTarget("real");
    expect(getTarget()).toBe("real");
  });
});

describe("normaliseUrl", () => {
  it("accepts an IP, an IP with port, or a full ws:// URL", () => {
    expect(normaliseUrl("192.168.4.1")).toBe("ws://192.168.4.1:81");
    expect(normaliseUrl(" 192.168.4.1:82 ")).toBe("ws://192.168.4.1:82");
    expect(normaliseUrl("ws://localhost:81")).toBe("ws://localhost:81");
  });
});

describe("SetupScreen", () => {
  it("has the robot choice, the address with a beep, a camera test and a reset", () => {
    const html = renderToStaticMarkup(<SetupScreen />);
    expect(html).toMatch(/role="radiogroup" aria-label="Where programs run"/);
    expect(html).toMatch(/aria-checked="true" class="on"><svg[^>]*>.*?<\/svg> Simulator only/);
    expect(html).toMatch(/id="esp32-url"/);
    expect(html).toMatch(/Beep the robot/);
    expect(html).toMatch(/aria-label="Live phone camera"/);
    expect(html).toMatch(/Reset classroom session/);
  });

  it("shows the real robot as chosen once the teacher picks it", () => {
    setTarget("real");
    expect(renderToStaticMarkup(<SetupScreen />)).toMatch(/aria-checked="true" class="on"><svg[^>]*>.*?<\/svg> Real robot/);
  });
});
