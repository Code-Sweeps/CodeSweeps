import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import TrackView from "./TrackView";
import { FREE_PLAY_STAR } from "./levels";

// No DOM library in this project, so these check the server-rendered SVG.

const base = { toleranceMm: 150, stepMm: 100, pose: { x: 0, y: 0, heading: 0 }, trail: [], offTrack: false };
const stars = (html: string) => (html.match(/⭐/g) ?? []).length;

describe("TrackView", () => {
  it("draws free play's star, on the same grid as the levels, with no path", () => {
    const html = renderToStaticMarkup(<TrackView {...base} path={null} star={FREE_PLAY_STAR} />);
    expect(html).toMatch(/class="track"/);
    expect(stars(html)).toBe(1);
    expect(html).not.toMatch(/stroke-dasharray/); // no level path
    expect(html).toMatch(/aria-label="Map of the robot and the star"/);
  });

  it("puts free play's star 6 steps straight ahead", () => {
    expect(FREE_PLAY_STAR).toEqual({ x: 600, y: 0 });
  });

  it("draws one star for a level, at the end of its path, even if a free-play star is passed", () => {
    const path = [
      { x: 0, y: 0 },
      { x: 300, y: 0 },
    ];
    const html = renderToStaticMarkup(<TrackView {...base} path={path} star={FREE_PLAY_STAR} />);
    expect(stars(html)).toBe(1);
    expect(html).toMatch(/stroke-dasharray/);
  });

  it("draws no star without a path or a star", () => {
    expect(stars(renderToStaticMarkup(<TrackView {...base} path={null} />))).toBe(0);
  });
});
