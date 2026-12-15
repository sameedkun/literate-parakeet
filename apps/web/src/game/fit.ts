/**
 * Fits a tile name into a box without breaking words and without an ellipsis: lines break only
 * at spaces, and the font shrinks (down to a readable minimum) until the name fits. Pure, so it
 * can be tested; the board passes a canvas-based measure.
 */
export interface FitOptions {
  min: number;
  max: number;
  /** Line height as a multiple of the font size. */
  lineHeight: number;
  maxLines: number;
  step?: number;
}

export type Measure = (text: string, size: number) => number;

/** Lines the text needs at this size, or null if a single word is wider than the box. */
export function wrap(text: string, width: number, size: number, measure: Measure): string[] | null {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    if (measure(word, size) > width) return null;
    const next = line ? `${line} ${word}` : word;
    if (line && measure(next, size) > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

export interface GroupFit {
  size: number;
  /** For each tile: show its short name. */
  short: boolean[];
  /** For each tile: it doesn't fit even at the minimum (the layout check fails on this). */
  overflow: boolean[];
}

export interface FitItem {
  name: string;
  shortName: string | undefined;
  box: { width: number; height: number };
  measure: Measure;
}

/**
 * One size for a whole row of tiles: the largest at which every tile fits, each with its full
 * name or, where needed, its short name. If even the minimum is too big for some tile, the row
 * uses the minimum and that tile shows its short name anyway (marked as overflowing): a name is
 * never left out.
 */
export function fitGroup(items: FitItem[], o: FitOptions): GroupFit {
  const step = o.step ?? 0.5;
  const fits = (text: string, it: FitItem, size: number) => {
    const lines = wrap(text, it.box.width, size, it.measure);
    return (
      !!lines &&
      lines.length <= o.maxLines &&
      lines.length * Math.ceil(size * o.lineHeight) <= it.box.height
    );
  };
  for (let size = o.max; size >= o.min - 1e-9; size -= step) {
    const short: boolean[] = [];
    let ok = true;
    for (const it of items) {
      if (fits(it.name, it, size)) short.push(false);
      else if (it.shortName && fits(it.shortName, it, size)) short.push(true);
      else {
        ok = false;
        break;
      }
    }
    if (ok) return { size, short, overflow: items.map(() => false) };
  }
  const short = items.map((it) => !fits(it.name, it, o.min) && !!it.shortName);
  const overflow = items.map(
    (it, i) => !fits(short[i] && it.shortName ? it.shortName : it.name, it, o.min),
  );
  return { size: o.min, short, overflow };
}
