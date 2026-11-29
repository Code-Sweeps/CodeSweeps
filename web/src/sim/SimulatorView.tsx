import { useEffect, useRef } from "react";
import type { FakeRobot } from "../robot/fakeRobot";
import { ROBOT_RADIUS_MM, type World } from "../robot/simWorld";
import "./SimulatorView.css";

// Top-down view of the simulated Roomba. Redraws every animation frame from
// the fake robot's pose, so nothing here goes through React state.

interface Props {
  robot: FakeRobot;
  /** One kid "step" in mm, used for the floor grid. */
  stepMm?: number;
}

const C = {
  floor: "#f8fafc",
  grid: "#e2e8f0",
  gridMajor: "#cbd5e1",
  wall: "#334155",
  box: "#d6a46c",
  boxEdge: "#9a6b3a",
  trail: "rgba(37, 99, 235, 0.55)",
  start: "#94a3b8",
  body: "#374151",
  ring: "#4b5563",
  button: "#9ca3af",
  bumper: "#6b7280",
  bumperHit: "#ef4444",
  arrow: "#ffffff",
};

export default function SimulatorView({ robot, stepMm = 100 }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let cssW = 0;
    let cssH = 0;
    const fit = () => {
      const world = robot.getWorld();
      if (!world) return;
      const dpr = window.devicePixelRatio || 1;
      cssW = wrap.clientWidth;
      cssH = (cssW * world.height) / world.width;
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${cssH}px`;
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const observer = new ResizeObserver(fit);
    observer.observe(wrap);
    fit();

    let frame = 0;
    const draw = () => {
      frame = requestAnimationFrame(draw);
      const world = robot.getWorld();
      if (!world || cssW === 0) return;
      if (Math.abs(canvas.width / (window.devicePixelRatio || 1) - cssW) > 1) fit();
      render(ctx, world, robot, cssW / world.width, stepMm, cssW, cssH);
    };
    draw();

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [robot, stepMm]);

  return (
    <div ref={wrapRef} className="sim-view">
      <canvas ref={canvasRef} aria-label="Simulated robot, seen from above" role="img" />
    </div>
  );
}

function render(
  ctx: CanvasRenderingContext2D,
  world: World,
  robot: FakeRobot,
  s: number, // css px per mm
  stepMm: number,
  w: number,
  h: number,
) {
  // World (mm, y up) -> canvas (px, y down).
  const X = (x: number) => x * s;
  const Y = (y: number) => (world.height - y) * s;

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = C.floor;
  ctx.fillRect(0, 0, w, h);

  // Floor grid: a line every step, a darker one every 5 steps.
  ctx.lineWidth = 1;
  for (let i = 1; i * stepMm < world.width; i++) {
    ctx.strokeStyle = i % 5 === 0 ? C.gridMajor : C.grid;
    ctx.beginPath();
    ctx.moveTo(X(i * stepMm) + 0.5, 0);
    ctx.lineTo(X(i * stepMm) + 0.5, h);
    ctx.stroke();
  }
  for (let i = 1; i * stepMm < world.height; i++) {
    ctx.strokeStyle = i % 5 === 0 ? C.gridMajor : C.grid;
    ctx.beginPath();
    ctx.moveTo(0, Y(i * stepMm) + 0.5);
    ctx.lineTo(w, Y(i * stepMm) + 0.5);
    ctx.stroke();
  }

  // Start spot.
  ctx.setLineDash([6, 5]);
  ctx.strokeStyle = C.start;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(X(world.start.x), Y(world.start.y), ROBOT_RADIUS_MM * s, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Obstacles.
  for (const r of world.obstacles) {
    ctx.fillStyle = C.box;
    ctx.strokeStyle = C.boxEdge;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(X(r.x), Y(r.y + r.h), r.w * s, r.h * s, 6);
    ctx.fill();
    ctx.stroke();
  }

  // Trail.
  const trail = robot.getTrail();
  if (trail.length > 1) {
    ctx.strokeStyle = C.trail;
    ctx.lineWidth = 4;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(X(trail[0].x), Y(trail[0].y));
    for (const p of trail) ctx.lineTo(X(p.x), Y(p.y));
    ctx.stroke();
  }

  // Robot.
  const pose = robot.getPose();
  const bump = robot.getBumpers();
  const cx = X(pose.x);
  const cy = Y(pose.y);
  const r = ROBOT_RADIUS_MM * s;
  const a = (-pose.heading * Math.PI) / 180; // canvas angle of "forward"
  const q = Math.PI / 2;

  ctx.fillStyle = C.body;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = C.ring;
  ctx.lineWidth = Math.max(2, r * 0.12);
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = C.button;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.22, 0, Math.PI * 2);
  ctx.fill();

  // Bumper: the front half, split into left and right. Lights red when pressed.
  ctx.lineWidth = Math.max(4, r * 0.2);
  ctx.lineCap = "butt";
  ctx.strokeStyle = bump.left ? C.bumperHit : C.bumper;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.92, a - q, a);
  ctx.stroke();
  ctx.strokeStyle = bump.right ? C.bumperHit : C.bumper;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.92, a, a + q);
  ctx.stroke();

  // Direction arrow.
  ctx.fillStyle = C.arrow;
  ctx.beginPath();
  ctx.moveTo(cx + Math.cos(a) * r * 0.62, cy + Math.sin(a) * r * 0.62);
  ctx.lineTo(cx + Math.cos(a + 2.5) * r * 0.38, cy + Math.sin(a + 2.5) * r * 0.38);
  ctx.lineTo(cx + Math.cos(a - 2.5) * r * 0.38, cy + Math.sin(a - 2.5) * r * 0.38);
  ctx.closePath();
  ctx.fill();
}
