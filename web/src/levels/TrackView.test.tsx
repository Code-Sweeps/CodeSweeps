import { describe, expect, it } from "vitest";
import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import TrackView from "./TrackView";
import { FREE_PLAY_AREA, FREE_PLAY_STAR, placeStar } from "./levels";

// No DOM library in this project, so these check the server-rendered SVG.

const base = { toleranceMm: 150, stepMm: 100, pose: { x: 0, y: 0, heading: 0 }, trail: [], offTrack: false };
const stars = (html: string) => (html.match(/class="duo duo-gold map-icon map-star"/g) ?? []).length;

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

describe("placing free play's star", () => {
  it("keeps the spot the kid chose inside the area", () => {
    expect(placeStar({ x: 300, y: -200 })).toEqual({ x: 300, y: -200 });
    expect(placeStar({ x: 5000, y: -5000 })).toEqual({ x: FREE_PLAY_AREA.maxX, y: FREE_PLAY_AREA.minY });
  });

  it("won't put the star on the start", () => {
    expect(placeStar({ x: 0, y: 0 })).toBeNull();
  });

  it("shows step dots and lets the star be moved only when placing is on", () => {
    const placing = renderToStaticMarkup(
      <TrackView {...base} path={null} star={FREE_PLAY_STAR} area={FREE_PLAY_AREA} onStarMove={() => {}} />,
    );
    expect(placing).toMatch(/class="track track-placing"/);
    expect(placing).toMatch(/role="button" aria-label="Star: 6 steps ahead. Use the arrow keys to move it."/);
    expect((placing.match(/fill="#c9d3e6"/g) ?? []).length).toBe(11 * 11); // a dot on every step of the area

    const running = renderToStaticMarkup(<TrackView {...base} path={null} star={FREE_PLAY_STAR} area={FREE_PLAY_AREA} />);
    expect(running).not.toMatch(/track-placing|role="button"|#c9d3e6/);
  });

  it("keeps the map the same size wherever the star is", () => {
    const box = (star: { x: number; y: number }) =>
      /viewBox="([^"]*)"/.exec(renderToStaticMarkup(<TrackView {...base} path={null} star={star} area={FREE_PLAY_AREA} />))![1];
    expect(box({ x: 600, y: 0 })).toBe(box({ x: 100, y: 500 }));
  });
});


describe("floor grid", () => {
  const lines = (html: string) => {
    const grid = /<g class="floor-grid"[^>]*>(.*?)<\/g>/.exec(html)![1];
    const v = [...grid.matchAll(/<line x1="(-?[\d.]+)" y1="[^"]*" x2="\1"/g)].map((m) => Number(m[1]));
    const h = [...grid.matchAll(/<line x1="[^"]*" y1="(-?[\d.]+)" x2="[^"]*" y2="\1"/g)].map((m) => Number(m[1]));
    return { v, h };
  };

  const cases: [string, Pick<ComponentProps<typeof TrackView>, "path" | "star" | "area">][] = [
    ["free play", { path: null, star: FREE_PLAY_STAR, area: FREE_PLAY_AREA }],
    ["a level", { path: [{ x: 0, y: 0 }, { x: 500, y: 0 }, { x: 500, y: 300 }] }],
  ];
  for (const [name, props] of cases) {
    it(`has lines through the start, one step apart (${name})`, () => {
      const { v, h } = lines(renderToStaticMarkup(<TrackView {...base} {...props} />));
      expect(v).toContain(0);
      expect(h).toContain(0);
      for (const set of [v, h]) {
        expect(set.length).toBeGreaterThan(5);
        for (let i = 1; i < set.length; i++) expect(set[i] - set[i - 1]).toBe(base.stepMm);
      }
    });
  }
});

describe("floor grid in a wide box", () => {
  it("reaches past the square map, so a wide box (camera hidden) has no blank edges", () => {
    const html = renderToStaticMarkup(<TrackView {...base} path={null} star={FREE_PLAY_STAR} area={FREE_PLAY_AREA} />);
    const [vx, vy, vw, vh] = /viewBox="([^"]*)"/.exec(html)![1].split(" ").map(Number);
    const grid = /<g class="floor-grid"[^>]*>(.*?)<\/g>/.exec(html)![1];
    const xs = [...grid.matchAll(/x1="(-?[\d.]+)"/g)].map((m) => Number(m[1]));
    const ys = [...grid.matchAll(/y1="(-?[\d.]+)"/g)].map((m) => Number(m[1]));
    // A 3:1 box shows the square plus a full square's width on each side.
    expect(Math.min(...xs)).toBeLessThanOrEqual(vx - vw + base.stepMm);
    expect(Math.max(...xs)).toBeGreaterThanOrEqual(vx + 2 * vw - base.stepMm);
    expect(Math.min(...ys)).toBeLessThanOrEqual(vy - vh + base.stepMm);
    expect(Math.max(...ys)).toBeGreaterThanOrEqual(vy + 2 * vh - base.stepMm);
  });
});
