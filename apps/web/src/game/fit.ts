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

/** The largest size at which `text` fits the box, or null if it doesn't fit even at `min`. */
export function fitSize(
  text: string,
  box: { width: number; height: number },
  measure: Measure,
  o: FitOptions,
): number | null {
  const step = o.step ?? 0.5;
  for (let size = o.max; size >= o.min - 1e-9; size -= step) {
    const lines = wrap(text, box.width, size, measure);
    // Browsers round each line box up to whole pixels.
    if (
      lines &&
      lines.length <= o.maxLines &&
      lines.length * Math.ceil(size * o.lineHeight) <= box.height
    )
      return size;
  }
  return null;
}

export interface NameFit {
  /** Show the short name instead of the full one. */
  short: boolean;
  size: number;
}

/** The full name if it fits, else the short name, else null (the tile shows no name). */
export function fitName(
  name: string,
  shortName: string | undefined,
  box: { width: number; height: number },
  measure: Measure,
  o: FitOptions,
): NameFit | null {
  const full = fitSize(name, box, measure, o);
  if (full !== null) return { short: false, size: full };
  if (shortName) {
    const short = fitSize(shortName, box, measure, o);
    if (short !== null) return { short: true, size: short };
  }
  return null;
}
