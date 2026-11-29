import { useMemo } from "react";

// A short burst of paper confetti. Changes to `burst` (a counter) replay it;
// 0 shows nothing. Skipped entirely for people who prefer reduced motion.

const COLOURS = ["#ff8fab", "#ffd166", "#7bdcb5", "#8ecaff", "#b8a1ff"];

export default function Confetti({ burst }: { burst: number }) {
  const pieces = useMemo(() => {
    if (!burst) return [];
    // Seeded from the burst count so a re-render doesn't reshuffle the pieces.
    let seed = burst * 9301 + 49297;
    const rand = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    return Array.from({ length: 36 }, (_, i) => ({
      id: `${burst}-${i}`,
      dx: (rand() - 0.5) * 360,
      dy: -120 - rand() * 160,
      rot: (rand() - 0.5) * 720,
      delay: rand() * 0.12,
      colour: COLOURS[i % COLOURS.length],
      round: rand() > 0.6,
    }));
  }, [burst]);

  const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (!burst || reduce) return null;

  return (
    <span className="confetti" aria-hidden="true" key={burst}>
      {pieces.map((p) => (
        <span
          key={p.id}
          className={`confetti-piece ${p.round ? "is-round" : ""}`}
          style={
            {
              "--dx": `${p.dx}px`,
              "--dy": `${p.dy}px`,
              "--rot": `${p.rot}deg`,
              animationDelay: `${p.delay}s`,
              background: p.colour,
            } as React.CSSProperties
          }
        />
      ))}
    </span>
  );
}
