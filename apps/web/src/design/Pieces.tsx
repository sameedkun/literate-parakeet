import type { ReactNode } from "react";
import type { Piece } from "./fixture";

/** Readable names for screen readers ("Hina's balloon"). */
export const PIECE_NAMES: Record<Piece, string> = {
  kite: "kite",
  cup: "chai cup",
  balloon: "balloon",
  plane: "paper plane",
  crown: "crown",
  anchor: "anchor",
  rocket: "rocket",
  star: "star",
};

// Each piece is filled shapes plus stroked lines on a 32 × 32 grid. Shapes are drawn twice:
// an outline pass (ink) and a colour pass, so pieces read on any background.
type Part = { d: string; kind: "fill" | "stroke" | "detail"; width?: number };

const PARTS: Record<Piece, Part[]> = {
  kite: [
    { kind: "stroke", d: "M16 24 C12 26.5 20 27.5 16 30.5", width: 1.8 },
    { kind: "fill", d: "M16 2.5 L27.5 13 L16 24 L4.5 13 Z" },
    { kind: "detail", d: "M16 2.5 V24 M4.5 13 H27.5" },
  ],
  cup: [
    {
      kind: "stroke",
      d: "M11.5 8.5 C10 6.5 13 5.5 11.5 3.5 M17.5 8.5 C16 6.5 19 5.5 17.5 3.5",
      width: 1.6,
    },
    { kind: "stroke", d: "M23 13.5 C28.5 13 28.5 20.5 22 20", width: 2.6 },
    { kind: "fill", d: "M5.5 11 H24.5 V16 A9.5 9.5 0 0 1 15 25.5 A9.5 9.5 0 0 1 5.5 16 Z" },
    { kind: "fill", d: "M3.5 27.5 C3.5 25.5 26.5 25.5 26.5 27.5 C26.5 29.5 3.5 29.5 3.5 27.5 Z" },
  ],
  balloon: [
    { kind: "stroke", d: "M12.5 23 L13.5 26.5 M19.5 23 L18.5 26.5", width: 1.4 },
    {
      kind: "fill",
      d: "M16 2.5 C7.5 2.5 4.5 8.5 4.5 12.5 C4.5 18.5 10.5 21.5 12.5 23.5 H19.5 C21.5 21.5 27.5 18.5 27.5 12.5 C27.5 8.5 24.5 2.5 16 2.5 Z",
    },
    { kind: "fill", d: "M12 26.5 H20 V30 Q20 30.5 19.5 30.5 H12.5 Q12 30.5 12 30 Z" },
    { kind: "detail", d: "M16 2.5 C11.5 8 11.5 18 13.5 23.5 M16 2.5 C20.5 8 20.5 18 18.5 23.5" },
  ],
  plane: [
    { kind: "fill", d: "M2.5 15 L29.5 3.5 L15 19 Z" },
    { kind: "fill", d: "M15 19 L29.5 3.5 L22.5 28.5 Z" },
    { kind: "fill", d: "M15 19 L13 26.5 L18.5 22.5 Z" },
  ],
  crown: [
    { kind: "fill", d: "M3.5 23 L5.5 9 L11.5 15.5 L16 5.5 L20.5 15.5 L26.5 9 L28.5 23 Z" },
    { kind: "fill", d: "M3.5 23.5 H28.5 V28 Q28.5 29 27.5 29 H4.5 Q3.5 29 3.5 28 Z" },
    {
      kind: "detail",
      d: "M5.5 9 m-0.1 0 a0.1 0.1 0 1 0 0.2 0 M16 5.5 m-0.1 0 a0.1 0.1 0 1 0 0.2 0 M26.5 9 m-0.1 0 a0.1 0.1 0 1 0 0.2 0",
    },
  ],
  anchor: [
    {
      kind: "stroke",
      d: "M16 9 V28.5 M9.5 13 H22.5 M5 19 C6 25.5 11 28.5 16 28.5 C21 28.5 26 25.5 27 19",
      width: 3,
    },
    { kind: "fill", d: "M16 1.5 A4 4 0 1 1 15.99 1.5 Z M16 3.8 A1.7 1.7 0 1 0 16.01 3.8 Z" },
    { kind: "fill", d: "M2 21.5 L5 15.5 L9 21 Z M30 21.5 L27 15.5 L23 21 Z" },
  ],
  rocket: [
    { kind: "fill", d: "M12.5 23.5 L16 30.5 L19.5 23.5 Z" },
    { kind: "fill", d: "M12 16 L6 22.5 L6.5 27 L12 23 Z M20 16 L26 22.5 L25.5 27 L20 23 Z" },
    { kind: "fill", d: "M16 1.5 C22.5 6.5 22.5 17 20.5 24 H11.5 C9.5 17 9.5 6.5 16 1.5 Z" },
    { kind: "detail", d: "M16 8.5 A2.8 2.8 0 1 1 15.99 8.5 Z" },
  ],
  star: [
    {
      kind: "fill",
      d: "M16 2 L20 11.3 L30 12.2 L22.4 18.8 L24.7 28.7 L16 23.5 L7.3 28.7 L9.6 18.8 L2 12.2 L12 11.3 Z",
    },
  ],
};

export interface PieceProps {
  piece: Piece;
  color: string;
  /** "Hina's balloon" */
  label: string;
  className?: string;
  /** Hidden from assistive tech when a surrounding element already names it. */
  decorative?: boolean;
}

export function PieceIcon({ piece, color, label, className, decorative }: PieceProps): ReactNode {
  const parts = PARTS[piece];
  return (
    <svg
      viewBox="0 0 32 32"
      className={["piece", `piece-${piece}`, className].filter(Boolean).join(" ")}
      style={{ "--piece": color } as React.CSSProperties}
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative ? true : undefined}
    >
      {/* Outline pass */}
      <g className="piece-outline">
        {parts.map((p, i) =>
          p.kind === "detail" ? null : (
            <path
              key={i}
              d={p.d}
              fill={p.kind === "fill" ? "currentColor" : "none"}
              stroke="currentColor"
              strokeWidth={p.kind === "fill" ? 3.2 : (p.width ?? 2) + 3}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ),
        )}
      </g>
      {/* Colour pass */}
      <g className="piece-fill">
        {parts.map((p, i) =>
          p.kind === "fill" ? (
            <path key={i} d={p.d} fill="var(--piece)" />
          ) : p.kind === "stroke" ? (
            <path
              key={i}
              d={p.d}
              fill="none"
              stroke="var(--piece)"
              strokeWidth={p.width ?? 2}
              strokeLinecap="round"
            />
          ) : null,
        )}
      </g>
      <g className="piece-detail">
        {parts.map((p, i) =>
          p.kind === "detail" ? (
            <path
              key={i}
              d={p.d}
              fill={piece === "rocket" ? "currentColor" : "none"}
              stroke="currentColor"
              strokeWidth={piece === "crown" ? 3.4 : 1.1}
              strokeLinecap="round"
            />
          ) : null,
        )}
      </g>
      <path
        className="piece-shine"
        d="M9 7 C11 5 14 4.5 16 4.5"
        fill="none"
        strokeLinecap="round"
      />
    </svg>
  );
}
