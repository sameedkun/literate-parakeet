import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAP_THEME_IDS, mapTheme } from "../screen/theme";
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
  ["--stamp", ["--tile"]],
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

  it("outlines stand out from what they surround (3 : 1)", () => {
    for (const bg of ["--page", "--surface"]) {
      expect(contrast(get("--edge"), get(bg)), `--edge on ${bg}`).toBeGreaterThanOrEqual(3);
    }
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
