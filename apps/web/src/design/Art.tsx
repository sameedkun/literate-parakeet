/**
 * Map art for the board centre and frame. Inline SVG, coloured through CSS variables so each
 * direction can restyle it: --art-back, --art-front, --art-window, --art-accent.
 */

/** Classic: an invented city skyline. */
export function Skyline({ className }: { className?: string }) {
  const back: [number, number, number][] = [
    [0, 40, 52],
    [38, 30, 70],
    [66, 34, 44],
    [98, 26, 86],
    [122, 40, 58],
    [160, 30, 96],
    [188, 36, 64],
    [222, 26, 78],
    [246, 42, 50],
    [286, 30, 90],
    [314, 38, 60],
    [350, 50, 74],
  ];
  const front: [number, number, number][] = [
    [10, 46, 34],
    [54, 30, 52],
    [82, 44, 30],
    [124, 34, 62],
    [176, 48, 40],
    [222, 34, 56],
    [254, 46, 36],
    [298, 34, 48],
    [330, 70, 30],
  ];
  return (
    <svg
      className={["art", "skyline", className].filter(Boolean).join(" ")}
      viewBox="0 0 400 130"
      preserveAspectRatio="xMidYMax meet"
      aria-hidden="true"
    >
      <g fill="var(--art-back)">
        {back.map(([x, w, h], i) => (
          <rect key={i} x={x} y={130 - h} width={w} height={h} rx="1.5" />
        ))}
        <path d="M160 34 L175 12 L190 34 Z" />
        <rect x="174" y="2" width="2" height="12" />
        <path d="M286 40 Q301 20 316 40 Z" />
      </g>
      <g fill="var(--art-front)">
        {front.map(([x, w, h], i) => (
          <rect key={i} x={x} y={130 - h} width={w} height={h} rx="1.5" />
        ))}
      </g>
      <g fill="var(--art-window)">
        {front.flatMap(([x, w, h], i) =>
          Array.from({ length: Math.floor((h - 10) / 10) }, (_, r) =>
            Array.from({ length: Math.floor((w - 6) / 10) }, (_, c) =>
              (r * 7 + c * 3 + i) % 4 === 0 ? null : (
                <rect
                  key={`${i}-${r}-${c}`}
                  x={x + 5 + c * 10}
                  y={130 - h + 6 + r * 10}
                  width="4"
                  height="5"
                  rx="0.8"
                />
              ),
            ),
          ),
        )}
      </g>
    </svg>
  );
}

/** Pakistan: a domed hall with minarets and arches, in the spirit of Mughal architecture. */
export function Minarets({ className }: { className?: string }) {
  return (
    <svg
      className={["art", "minarets", className].filter(Boolean).join(" ")}
      viewBox="0 0 400 130"
      preserveAspectRatio="xMidYMax meet"
      aria-hidden="true"
    >
      <g fill="var(--art-back)">
        <rect x="40" y="30" width="12" height="100" />
        <path d="M36 32 Q46 10 56 32 Z" />
        <rect x="348" y="30" width="12" height="100" />
        <path d="M344 32 Q354 10 364 32 Z" />
        <rect x="100" y="50" width="10" height="80" />
        <path d="M96 52 Q105 34 114 52 Z" />
        <rect x="290" y="50" width="10" height="80" />
        <path d="M286 52 Q295 34 304 52 Z" />
      </g>
      <g fill="var(--art-front)">
        <path d="M150 70 Q200 0 250 70 Z" />
        <rect x="198" y="6" width="4" height="16" />
        <path d="M120 130 V78 Q130 64 140 78 V70 H260 V78 Q270 64 280 78 V130 Z" />
      </g>
      <g fill="var(--art-window)">
        {[138, 172, 206, 240].map((x) => (
          <path key={x} d={`M${x} 130 V104 Q${x + 11} 86 ${x + 22} 104 V130 Z`} />
        ))}
      </g>
    </svg>
  );
}

const TRUCK = ["#e63946", "#ffd60a", "#2b9348", "#1d4ed8", "#d6336c", "#ff8c00"] as const;

/**
 * A truck-art border tile (chevrons, petals and dots), as a data URI for CSS backgrounds.
 * `size` is the tile height in px.
 */
export function truckArtBorder(size = 28): string {
  const w = size * 3;
  const h = size;
  const tri = (x: number, c: string, up: boolean) =>
    up
      ? `<path d="M${x} ${h} L${x + size / 2} ${h * 0.45} L${x + size} ${h} Z" fill="${c}"/>`
      : `<path d="M${x} 0 L${x + size / 2} ${h * 0.55} L${x + size} 0 Z" fill="${c}"/>`;
  const petal = (cx: number, c: string) =>
    `<ellipse cx="${cx}" cy="${h / 2}" rx="${size * 0.16}" ry="${size * 0.3}" fill="${c}"/>` +
    `<circle cx="${cx}" cy="${h / 2}" r="${size * 0.07}" fill="#fff"/>`;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
    `<rect width="${w}" height="${h}" fill="#14213d"/>` +
    tri(0, TRUCK[0], true) +
    tri(size, TRUCK[1], true) +
    tri(size * 2, TRUCK[2], true) +
    tri(0, TRUCK[3], false) +
    tri(size, TRUCK[4], false) +
    tri(size * 2, TRUCK[5], false) +
    petal(size / 2, TRUCK[1]) +
    petal(size * 1.5, TRUCK[0]) +
    petal(size * 2.5, TRUCK[2]) +
    `<circle cx="0" cy="${h / 2}" r="${size * 0.06}" fill="#fff"/><circle cx="${w}" cy="${h / 2}" r="${size * 0.06}" fill="#fff"/>` +
    `</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/** A truck-art rosette: eight petals in alternating colours around a mirrored centre. */
export function Rosette({ className }: { className?: string }) {
  const petals = Array.from({ length: 8 }, (_, i) => i * 45);
  return (
    <svg
      className={["art", "rosette", className].filter(Boolean).join(" ")}
      viewBox="-50 -50 100 100"
      aria-hidden="true"
    >
      {petals.map((deg, i) => (
        <g key={deg} transform={`rotate(${deg})`}>
          <path
            d="M0 -8 C10 -18 10 -34 0 -46 C-10 -34 -10 -18 0 -8 Z"
            fill={TRUCK[i % TRUCK.length]}
            stroke="#14213d"
            strokeWidth="1.6"
          />
          <path d="M0 -14 C4 -20 4 -30 0 -36 C-4 -30 -4 -20 0 -14 Z" fill="#fff" opacity="0.85" />
        </g>
      ))}
      {petals.map((deg) => (
        <circle
          key={`d${deg}`}
          cx="0"
          cy="-42"
          r="2.4"
          fill="#fff"
          stroke="#14213d"
          strokeWidth="1"
          transform={`rotate(${deg + 22.5})`}
        />
      ))}
      <circle r="11" fill="#ffd60a" stroke="#14213d" strokeWidth="2" />
      <circle r="5" fill="#e63946" stroke="#14213d" strokeWidth="1.5" />
    </svg>
  );
}
