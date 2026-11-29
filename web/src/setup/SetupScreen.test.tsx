import { afterEach, describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import SetupScreen from "./SetupScreen";
import { DEFAULT_ESP32_URL, getTarget, loadUrl, normaliseUrl, setTarget } from "../app/robotSession";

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

describe("robot address", () => {
  it("defaults to roomba.local, where firmware-idf serves its link", () => {
    expect(DEFAULT_ESP32_URL).toBe("ws://roomba.local/ws");
    expect(loadUrl()).toBe(DEFAULT_ESP32_URL);
  });

  it("adds ws:// and /ws, and no port", () => {
    expect(normaliseUrl("roomba.local")).toBe("ws://roomba.local/ws");
    expect(normaliseUrl(" 192.168.1.5 ")).toBe("ws://192.168.1.5/ws");
    expect(normaliseUrl("roomba.local/ws")).toBe("ws://roomba.local/ws");
    expect(normaliseUrl("")).toBe(DEFAULT_ESP32_URL);
  });

  it("keeps a full URL, a port and a path", () => {
    // This one used to come out as ws://roomba.local/ws:81.
    expect(normaliseUrl("ws://roomba.local/ws")).toBe("ws://roomba.local/ws");
    expect(normaliseUrl("ws://192.168.1.5:80/ws")).toBe("ws://192.168.1.5/ws");
    expect(normaliseUrl("localhost:81")).toBe("ws://localhost:81/ws"); // the fake ESP32
    expect(normaliseUrl("ws://10.0.0.2:8181/robot")).toBe("ws://10.0.0.2:8181/robot");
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
