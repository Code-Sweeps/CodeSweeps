import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import ConnectionPill from "./ConnectionPill";
import type { ConnectionStatus } from "../robot/esp32Robot";

const links: ConnectionStatus[] = ["off", "connecting", "connected", "silent", "reconnecting", "replaced"];

describe("ConnectionPill", () => {
  it("says Connected only when the robot is connected, and Disconnected otherwise", () => {
    for (const link of links) {
      const html = renderToStaticMarkup(<ConnectionPill link={link} />);
      expect(html).toMatch(new RegExp(`link-${link}[^]*${link === "connected" ? ">\\s*Connected" : "Disconnected"}`));
      expect(html).toMatch(/role="status"/);
    }
  });

  it("keeps the detail in the tooltip", () => {
    expect(renderToStaticMarkup(<ConnectionPill link="connecting" />)).toMatch(/title="Finding robot…"/);
  });
});
