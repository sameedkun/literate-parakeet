import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

/** Zoom limits and the double-tap step. */
export const ZOOM_MAX = 3;
const DOUBLE_TAP_ZOOM = 2.2;
/** Two taps closer than this (ms, px) are a double tap. */
const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_PX = 30;
/** A touch that moves further than this is a pan or pinch, not a tap. */
const TAP_SLOP_PX = 8;

interface Point {
  x: number;
  y: number;
}

export interface View {
  scale: number;
  x: number;
  y: number;
}

export const IDENTITY: View = { scale: 1, x: 0, y: 0 };

/** Keeps a zoomed board covering its box: no gaps at the edges (transform origin top left). */
export function clampView(v: View, width: number, height: number): View {
  const scale = Math.min(ZOOM_MAX, Math.max(1, v.scale));
  if (scale === 1) return IDENTITY;
  const clamp = (t: number, size: number) => Math.min(0, Math.max(size * (1 - scale), t));
  return { scale, x: clamp(v.x, width), y: clamp(v.y, height) };
}

/** Zooms to `scale` keeping the point (px, py) of the box where it is on screen. */
export function zoomAt(v: View, scale: number, px: number, py: number): View {
  const k = scale / v.scale;
  return { scale, x: px - (px - v.x) * k, y: py - (py - v.y) * k };
}

/**
 * Pinch-zoom, double-tap zoom and panning for the board on touch screens (mouse and keyboard are
 * untouched). A single tap on a tile waits a moment for a possible second tap, then goes through
 * as a normal click, so tapping a tile still opens its card. Taps on other buttons are never
 * delayed. Returns the view and a reset.
 */
export function useBoardZoom(ref: RefObject<HTMLElement | null>): {
  view: View;
  reset: () => void;
} {
  const [view, setViewState] = useState<View>(IDENTITY);
  const viewRef = useRef(view);
  const setView = useCallback((v: View) => {
    viewRef.current = v;
    setViewState(v);
  }, []);
  const reset = useCallback(() => setView(IDENTITY), [setView]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const pointers = new Map<number, Point>();
    let gesture: { start: View; points: Point[]; moved: boolean } | null = null;
    let lastType = "mouse";
    let suppressClick = false;
    let lastTap: { t: number; x: number; y: number } | null = null;
    let pendingTap: number | null = null;
    let replaying = false;

    /** A screen point in the (untransformed) box's coordinates. */
    const local = (p: { clientX: number; clientY: number }): Point => {
      const r = el.getBoundingClientRect();
      return { x: p.clientX - r.left, y: p.clientY - r.top };
    };
    const commit = (v: View) => setView(clampView(v, el.offsetWidth, el.offsetHeight));
    const begin = () => {
      gesture = { start: viewRef.current, points: [...pointers.values()], moved: !!gesture?.moved };
    };

    const onDown = (e: PointerEvent) => {
      lastType = e.pointerType;
      if (e.pointerType !== "touch") return;
      if (pointers.size === 0) gesture = null;
      pointers.set(e.pointerId, local(e));
      begin();
    };
    const onMove = (e: PointerEvent) => {
      if (!gesture || !pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, local(e));
      const [a, b] = [...pointers.values()];
      const [a0, b0] = gesture.points;
      if (!a || !a0) return;
      if (Math.hypot(a.x - a0.x, a.y - a0.y) > TAP_SLOP_PX) gesture.moved = true;
      const s = gesture.start;
      if (b && b0) {
        // Pinch: the point between the fingers stays under them.
        e.preventDefault();
        gesture.moved = true;
        const d0 = Math.hypot(b0.x - a0.x, b0.y - a0.y) || 1;
        const scale = Math.min(
          ZOOM_MAX,
          Math.max(1, (s.scale * Math.hypot(b.x - a.x, b.y - a.y)) / d0),
        );
        const m0 = { x: (a0.x + b0.x) / 2, y: (a0.y + b0.y) / 2 };
        const z = zoomAt(s, scale, m0.x, m0.y);
        commit({ scale, x: z.x + (a.x + b.x) / 2 - m0.x, y: z.y + (a.y + b.y) / 2 - m0.y });
      } else if (s.scale > 1 && gesture.moved) {
        e.preventDefault();
        commit({ scale: s.scale, x: s.x + a.x - a0.x, y: s.y + a.y - a0.y });
      }
    };
    const onUp = (e: PointerEvent) => {
      if (!pointers.delete(e.pointerId)) return;
      if (gesture?.moved) suppressClick = true;
      if (pointers.size > 0) begin();
      else window.setTimeout(() => (suppressClick = false), 0);
    };

    const onClick = (e: MouseEvent) => {
      if (replaying || lastType !== "touch") return;
      if (suppressClick) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      const target = e.target as HTMLElement;
      if (target.closest(".zoom-reset")) return;
      const tile = target.closest<HTMLElement>(".tile");
      const control = target.closest("button, a, input, select, label");
      const now = performance.now();
      const p = local(e);
      if (
        lastTap &&
        now - lastTap.t < DOUBLE_TAP_MS &&
        Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < DOUBLE_TAP_PX
      ) {
        lastTap = null;
        if (pendingTap !== null) window.clearTimeout(pendingTap);
        pendingTap = null;
        e.preventDefault();
        e.stopPropagation();
        const v = viewRef.current;
        if (v.scale > 1) setView(IDENTITY);
        else commit(zoomAt(v, DOUBLE_TAP_ZOOM, p.x, p.y));
        return;
      }
      lastTap = { t: now, ...p };
      // Other controls (the moves in the centre) are never delayed.
      if (!tile || (control && !tile.contains(control))) return;
      e.preventDefault();
      e.stopPropagation();
      pendingTap = window.setTimeout(() => {
        pendingTap = null;
        replaying = true;
        tile.click();
        replaying = false;
      }, DOUBLE_TAP_MS);
    };

    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove, { passive: false });
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    el.addEventListener("click", onClick, true);
    return () => {
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      el.removeEventListener("click", onClick, true);
      if (pendingTap !== null) window.clearTimeout(pendingTap);
    };
  }, [ref, setView]);

  return { view, reset };
}
