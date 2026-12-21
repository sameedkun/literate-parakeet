import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { estates } from "@game/engine";
import {
  bandColor,
  MAP_THEME_IDS,
  mapTheme,
  OWNER_TINT,
  PLAYER_COLORS,
  TILE_COLORS,
} from "../screen/theme";
import { resolveColorMode, THEME_COLORS } from "./theme-mode";

const css = readFileSync(new URL("../styles/tokens.css", import.meta.url), "utf8");

/** The custom properties declared in the first block that starts with `selector {`. */
function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  const body = css.slice(start, css.indexOf("\n}", start));
  return Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]]));
}

const light = block(":root");
const dark = { ...light, ...block(':root[data-theme="dark"]') };

function luminance(hex: string): number {
  const c = (hex.match(/^#(\w\w)(\w\w)(\w\w)$/)?.slice(1) ?? []).map((x) => {
    const v = parseInt(x, 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  if (c.length !== 3) throw new Error(`Not a #rrggbb colour: ${hex}`);
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}

function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

/** `color-mix(in srgb, a share, b)` for #rrggbb colours. */
function mix(a: string, b: string, share: number): string {
  const parts = (hex: string) => (hex.match(/\w\w/g) ?? []).map((x) => parseInt(x, 16));
  const [pa, pb] = [parts(a), parts(b)];
  return `#${pa
    .map((v, i) =>
      Math.round(v * share + (pb[i] ?? 0) * (1 - share))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

/** Text tokens and the backgrounds they appear on: WCAG AA, 4.5 : 1. */
const TEXT: [string, string[]][] = [
  [
    "--ink",
    [
      "--page",
      "--surface",
      "--surface-current",
      "--surface-quiet",
      "--tile",
      "--corner",
      "--centre",
      "--warn-bg",
      "--danger-bg",
      "--ok-bg",
      "--note-bg",
      "--accent",
    ],
  ],
  ["--ink-soft", ["--page", "--surface", "--surface-quiet", "--tile"]],
  ["--money-in", ["--surface", "--tile"]],
  ["--money-out", ["--surface", "--tile"]],
  ["--primary-ink", ["--primary"]],
  ["--on-alert", ["--alert"]],
  ["--stamp", ["--tile", "--surface"]],
  ["--on-house", ["--house"]],
  ["--on-hotel", ["--hotel"]],
];

describe.each([
  ["light", light],
  ["dark", dark],
])("%s tokens", (_, tokens) => {
  const get = (name: string) => {
    const v = tokens[name];
    if (!v) throw new Error(`Missing token ${name}`);
    return v;
  };

  it.each(TEXT)("%s text meets AA on its backgrounds", (fg, bgs) => {
    for (const bg of bgs) {
      expect(contrast(get(fg), get(bg)), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("text on a tile tinted in any player's colour meets AA", () => {
    const tint = parseFloat(get("--owner-tint")) / 100;
    for (const color of PLAYER_COLORS) {
      const bg = mix(color, get("--tile"), tint);
      for (const fg of ["--ink", "--ink-soft"]) {
        expect(contrast(get(fg), bg), `${fg} on ${color} tint`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("outlines stand out from what they surround (3 : 1)", () => {
    for (const bg of ["--page", "--surface"]) {
      expect(contrast(get("--edge"), get(bg)), `--edge on ${bg}`).toBeGreaterThanOrEqual(3);
    }
  });

  it("house and hotel chips stand out from any tile (3 : 1)", () => {
    const tint = parseFloat(get("--owner-tint")) / 100;
    const tiles = [get("--tile"), ...PLAYER_COLORS.map((c) => mix(c, get("--tile"), tint))];
    for (const chip of ["--house", "--hotel"]) {
      for (const bg of tiles) {
        expect(contrast(get(chip), bg), `${chip} on ${bg}`).toBeGreaterThanOrEqual(3);
      }
    }
  });
});

describe("colour group bands", () => {
  it("know the tile colour and owner tint from tokens.css", () => {
    expect(TILE_COLORS.light).toBe(light["--tile"]);
    expect(TILE_COLORS.dark).toBe(dark["--tile"]);
    expect(OWNER_TINT * 100).toBe(parseFloat(light["--owner-tint"]!));
  });

  it.each(Object.keys(estates.BUILT_IN_MAPS))(
    "%s: every band stands out from its tile at 3 : 1, owned or not, in both modes",
    (id) => {
      const map = estates.BUILT_IN_MAPS[id]!;
      for (const [mode, tokens] of [
        ["light", light],
        ["dark", dark],
      ] as const) {
        const tile = tokens["--tile"]!;
        const tint = parseFloat(tokens["--owner-tint"]!) / 100;
        for (const group of map.groups) {
          const band = bandColor(group.color, mode);
          for (const bg of [tile, ...PLAYER_COLORS.map((c) => mix(c, tile, tint))]) {
            expect(contrast(band, bg), `${mode} ${group.id} on ${bg}`).toBeGreaterThanOrEqual(3);
          }
        }
      }
    },
  );

  it("keeps a map colour that already stands out", () => {
    expect(bandColor("#3557b7", "light")).toBe("#3557b7");
    expect(bandColor("#e0b520", "dark")).toBe("#e0b520");
  });
});

describe("map themes", () => {
  it.each(MAP_THEME_IDS)("%s: the map name and centre text read in both modes", (id) => {
    const theme = mapTheme(id);
    for (const [vars, ink] of [
      [theme.vars, light["--ink"]!],
      [theme.darkVars, dark["--ink"]!],
    ] as const) {
      expect(contrast(ink, vars["--accent"]!)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(ink, vars["--centre"]!)).toBeGreaterThanOrEqual(4.5);
      expect(Object.keys(vars).sort()).toEqual(Object.keys(theme.vars).sort());
    }
  });
});

describe("colour mode", () => {
  it("follows the device on System and the choice otherwise", () => {
    expect(resolveColorMode("system", true)).toBe("dark");
    expect(resolveColorMode("system", false)).toBe("light");
    expect(resolveColorMode("light", true)).toBe("light");
    expect(resolveColorMode("dark", false)).toBe("dark");
  });

  it("uses each mode's page colour for the browser chrome", () => {
    expect(THEME_COLORS.light).toBe(light["--page"]);
    expect(THEME_COLORS.dark).toBe(dark["--page"]);
  });
});
