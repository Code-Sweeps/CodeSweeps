import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import { Bell, BellIcon, Check, CheckCircleIcon, Star, StarIcon, type AppIcon } from "../app/icons";
import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import type { Pose } from "../robot/fakeRobot";
import type { Pt } from "./pathTracker";

// Top-down view of the level path and where the robot thinks it is.
// Works in mm. On screen, the robot's starting "forward" points up.

interface Props {
  path: Pt[] | null;
  toleranceMm: number;
  stepMm: number;
  pose: Pose;
  trail: Pt[];
  offTrack: boolean;
  /** Hide the robot, e.g. in the level maker's preview. */
  showRobot?: boolean;
  /** The robot is backing up: tint it and draw arrows behind it. */
  rewinding?: boolean;
  /** Bell spots: where the robot must stop and play a song. */
  stops?: { at: Pt; label: string; done: boolean }[];
  /** A star to drive to when there is no path (free play). Levels put theirs at the path's end. */
  star?: Pt | null;
  /**
   * Free play: tap or drag on the map (or use the arrow keys on the star) to
   * move the star. Called with the spot snapped to whole steps. Leave it out
   * to make the star stay put, e.g. while a program runs.
   */
  onStarMove?: (p: Pt) => void;
  /** Free play: the area the map always shows, so it doesn't jump while the star moves. */
  area?: { minX: number; maxX: number; minY: number; maxY: number };
}

const ROBOT_RADIUS = 170; // a Roomba is about 34 cm across

// Robot frame (x forward, y left) -> screen (x right, y down).
const sx = (p: Pt) => -p.y;
const sy = (p: Pt) => -p.x;

export default function TrackView({
  path,
  toleranceMm,
  stepMm,
  pose,
  trail,
  offTrack,
  showRobot = true,
  rewinding = false,
  stops = [],
  star = null,
  onStarMove,
  area,
}: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const dragging = useRef(false);
  const corners = area
    ? [
        { x: area.minX, y: area.minY },
        { x: area.maxX, y: area.maxY },
      ]
    : [];
  const all = [...(path ?? []), ...(star ? [star] : []), ...corners, ...trail, pose, { x: 0, y: 0 }];
  const pad = 300;
  let minX = Math.min(...all.map(sx)) - pad;
  let maxX = Math.max(...all.map(sx)) + pad;
  let minY = Math.min(...all.map(sy)) - pad;
  let maxY = Math.max(...all.map(sy)) + pad;
  // Keep a minimum size and a square-ish shape so small levels aren't huge.
  const size = Math.max(1200, maxX - minX, maxY - minY);
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  minX = cx - size / 2;
  maxX = cx + size / 2;
  minY = cy - size / 2;
  maxY = cy + size / 2;

  const toPts = (pts: Pt[]) => pts.map((p) => `${sx(p)},${sy(p)}`).join(" ");

  // The floor grid: one square per step, with lines through the start (0, 0),
  // drawn in mm like everything else so it scales with the map and the step
  // dots, the start and the star sit on its crossings at any zoom.
  // The map is square, but its box may not be (e.g. wider with the camera
  // hidden): the browser centres the square and shows what's around it, so
  // the grid reaches well past the square to fill boxes up to 3:1 either way.
  const reach = size; // extra on each side
  const g0x = minX - reach;
  const g1x = maxX + reach;
  const g0y = minY - reach;
  const g1y = maxY + reach;
  const gridX: number[] = [];
  const gridY: number[] = [];
  for (let g = Math.ceil(g0x / stepMm) * stepMm; g <= g1x; g += stepMm) gridX.push(g);
  for (let g = Math.ceil(g0y / stepMm) * stepMm; g <= g1y; g += stepMm) gridY.push(g);
  const dots = path ? stepDots(path, stepMm) : [];
  const end = path?.[path.length - 1];
  const h = (pose.heading * Math.PI) / 180;
  const nose = {
    x: pose.x + Math.cos(h) * ROBOT_RADIUS,
    y: pose.y + Math.sin(h) * ROBOT_RADIUS,
  };
  // A point `back` mm behind the robot and `side` mm to its left.
  const behind = (back: number, side: number): Pt => ({
    x: pose.x - Math.cos(h) * back - Math.sin(h) * side,
    y: pose.y - Math.sin(h) * back + Math.cos(h) * side,
  });
  const chevrons = [ROBOT_RADIUS + 70, ROBOT_RADIUS + 170].map((d) =>
    toPts([behind(d - 70, 80), behind(d, 0), behind(d - 70, -80)]),
  );
  const ink = offTrack ? "#e07272" : rewinding ? "#4c8dff" : "#334155";

  // ---- moving the star (free play)
  const snap = (v: number) => Math.round(v / stepMm) * stepMm;
  /** Where on the floor a pointer is, snapped to whole steps. */
  const floorAt = (e: PointerEvent<SVGSVGElement>): Pt | null => {
    const svg = svgRef.current;
    const m = svg?.getScreenCTM();
    if (!svg || !m) return null;
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    // screen (x right, y down) -> robot frame (x forward, y left)
    return { x: snap(-pt.y), y: snap(-pt.x) };
  };
  const moveTo = (e: PointerEvent<SVGSVGElement>) => {
    const p = floorAt(e);
    if (p && onStarMove) onStarMove(p);
  };
  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    if (!onStarMove) return;
    dragging.current = true;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    moveTo(e);
  };
  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    if (dragging.current) moveTo(e);
  };
  const onPointerUp = () => {
    dragging.current = false;
  };
  const onStarKey = (e: KeyboardEvent<SVGGElement>) => {
    if (!star || !onStarMove) return;
    // On screen, forward is up and left is left.
    const step: Record<string, Pt> = {
      ArrowUp: { x: stepMm, y: 0 },
      ArrowDown: { x: -stepMm, y: 0 },
      ArrowLeft: { x: 0, y: stepMm },
      ArrowRight: { x: 0, y: -stepMm },
    };
    const d = step[e.key];
    if (!d) return;
    e.preventDefault();
    e.stopPropagation(); // arrow keys move the star, not the page
    onStarMove({ x: star.x + d.x, y: star.y + d.y });
  };
  // A faint dot on every step, so kids can see where the star can go.
  const stepGrid: Pt[] = [];
  if (onStarMove && area) {
    for (let x = snap(area.minX); x <= area.maxX; x += stepMm) {
      for (let y = snap(area.minY); y <= area.maxY; y += stepMm) stepGrid.push({ x, y });
    }
  }

  return (
    <svg
      ref={svgRef}
      className={onStarMove ? "track track-placing" : "track"}
      viewBox={`${minX} ${minY} ${maxX - minX} ${maxY - minY}`}
      role="img"
      aria-label={path ? "Map of the level path and the robot" : "Map of the robot and the star"}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <g className="floor-grid" aria-hidden>
        {gridX.map((g) => (
          <line key={`x${g}`} x1={g} y1={g0y} x2={g} y2={g1y} />
        ))}
        {gridY.map((g) => (
          <line key={`y${g}`} x1={g0x} y1={g} x2={g1x} y2={g} />
        ))}
      </g>
      {stepGrid.map((d, i) => (
        <circle key={i} cx={sx(d)} cy={sy(d)} r={12} fill="#c9d3e6" />
      ))}
      {path && (
        <>
          {/* the allowed band around the path */}
          <polyline
            points={toPts(path)}
            fill="none"
            stroke="#dcebff"
            strokeWidth={toleranceMm * 2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <polyline
            points={toPts(path)}
            fill="none"
            stroke="#7aa2ec"
            strokeWidth={14}
            strokeDasharray="40 30"
            strokeLinejoin="round"
          />
          {dots.map((d, i) => (
            <circle key={i} cx={sx(d)} cy={sy(d)} r={16} fill="#4f74c4" />
          ))}
          {end && <MapStar x={sx(end)} y={sy(end)} />}
          {stops.map((st, i) => {
            // A bell on the star sits beside it, so both stay visible.
            const onEnd = end && Math.hypot(st.at.x - end.x, st.at.y - end.y) < 1;
            const bx = sx(st.at) + (onEnd ? 190 : 0);
            const by = sy(st.at) + (onEnd ? -40 : 0);
            return (
              <g key={i} className={`sound-stop ${st.done ? "is-done" : ""}`}>
                <circle
                  cx={bx}
                  cy={by}
                  r={onEnd ? 80 : 110}
                  fill={st.done ? "#c9f2dc" : "#fff3c4"}
                  stroke="#1f2240"
                  strokeWidth={10}
                />
                <MapIcon
                  icon={st.done ? Check : Bell}
                  shadow={st.done ? CheckCircleIcon : BellIcon}
                  x={bx}
                  y={by}
                  size={onEnd ? 110 : 140}
                />
                <text
                  x={bx}
                  y={by + (onEnd ? 150 : 185)}
                  fontSize={70}
                  fontWeight={700}
                  textAnchor="middle"
                  fill="#1f2240"
                  stroke="#ffffff"
                  strokeWidth={18}
                  paintOrder="stroke"
                >
                  {st.label}
                </text>
              </g>
            );
          })}

        </>
      )}

      {/* free play's star: no path, just somewhere to drive to */}
      {!path && star && (
        <g
          className="free-star"
          tabIndex={onStarMove ? 0 : undefined}
          role={onStarMove ? "button" : undefined}
          aria-label={onStarMove ? `Star: ${starWords(star, stepMm)}. Use the arrow keys to move it.` : undefined}
          onKeyDown={onStarKey}
        >
          <MapStar x={sx(star)} y={sy(star)} />
        </g>
      )}

      {/* start marker */}
      <circle
        cx={0}
        cy={0}
        r={60}
        fill="none"
        stroke="#3fae6a"
        strokeWidth={14}
      />

      {/* where the robot has been */}
      {trail.length > 1 && (
        <polyline
          points={toPts(trail)}
          fill="none"
          stroke={offTrack ? "#e07272" : "#f2a65a"}
          strokeWidth={22}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      )}

      {/* the robot */}
      {showRobot && (
        <>
          {rewinding &&
            chevrons.map((pts, i) => (
              <polyline
                key={i}
                className="rewind-chevron"
                points={pts}
                fill="none"
                stroke={ink}
                strokeWidth={22}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={i === 0 ? 0.9 : 0.5}
              />
            ))}
          <circle
            cx={sx(pose)}
            cy={sy(pose)}
            r={ROBOT_RADIUS}
            fill={offTrack ? "#ffe0e0" : rewinding ? "#dbe8ff" : "#e2e8f0"}
            fillOpacity={0.5}
            stroke={ink}
            strokeWidth={14}
          />
          <line
            x1={sx(pose)}
            y1={sy(pose)}
            x2={sx(nose)}
            y2={sy(nose)}
            stroke={ink}
            strokeWidth={24}
            strokeLinecap="round"
          />
          {/* the robot's centre: this is what has to land on the star */}
          <circle cx={sx(pose)} cy={sy(pose)} r={26} fill={ink} />
        </>
      )}
    </svg>
  );
}

/** "3 steps ahead, 2 steps left", for screen readers. */
function starWords(p: Pt, stepMm: number): string {
  const f = Math.round(p.x / stepMm);
  const l = Math.round(p.y / stepMm);
  const part = (n: number, pos: string, neg: string) =>
    n === 0 ? null : `${Math.abs(n)} step${Math.abs(n) === 1 ? "" : "s"} ${n > 0 ? pos : neg}`;
  return [part(f, "ahead", "back"), part(l, "left", "right")].filter(Boolean).join(", ") || "on the start";
}

/** A dot every step along the path, so kids can count steps. */
function stepDots(path: Pt[], stepMm: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    // Straight or 45°: one dot per grid step, so a diagonal step is corner to corner.
    const n = Math.round(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) / stepMm);
    for (let k = 1; k <= n; k++) {
      out.push({
        x: a.x + ((b.x - a.x) * k) / n,
        y: a.y + ((b.y - a.y) * k) / n,
      });
    }
  }
  return out;
}

/**
 * An icon centred on (x, y) on the map, like a sticker: the coloured duotone
 * icon on top of a solid ink copy nudged down and right.
 */
function MapIcon({
  icon: Icon,
  shadow: Shadow,
  x,
  y,
  size,
  className,
}: {
  icon: AppIcon;
  shadow: PhosphorIcon;
  x: number;
  y: number;
  size: number;
  className?: string;
}) {
  const at = { x: x - size / 2, y: y - size / 2, width: size, height: size };
  const nudge = size * 0.05;
  return (
    <g aria-hidden>
      <Shadow weight="fill" color="#1f2240" {...at} x={at.x + nudge} y={at.y + nudge} />
      <Icon color="#1f2240" className={`map-icon ${className ?? ""}`.trim()} {...at} />
    </g>
  );
}

/** The goal star: gold, with an ink outline and a sticker shadow. */
function MapStar({ x, y }: { x: number; y: number }) {
  return <MapIcon icon={Star} shadow={StarIcon} x={x} y={y} size={210} className="map-star" />;
}
