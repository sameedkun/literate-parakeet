import type { estates } from "@game/engine";
import { Trophy } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { buzz } from "../app/haptics";
import { play, type SoundName } from "../app/sound";
import { money } from "../game/format";
import { MOMENT_MS, type Moment } from "../game/moments";
import type { Snapshot } from "../game/store";
import { PieceIcon } from "./art/Pieces";
import { playerColor, playerPiece } from "./theme";
import "./moments.css";

/**
 * The game's moments (proposal 0003, direction C, toned down by decision 0007): a short animation
 * and a sound for buying, rent, salary, doubles, jail, cards, building, mortgages, auctions,
 * bankruptcy and winning. Everything here is decoration over the board: it never blocks a tap
 * (except the winner's banner, which can be dismissed), and Skip animation cuts it short.
 *
 * With reduced motion nothing moves: a moment shows a still label for a moment instead, and the
 * log line is announced to screen readers as before.
 */

interface Point {
  x: number;
  y: number;
  /** The element's size, for effects that cover it (jail bars). */
  w: number;
  h: number;
  /** How far words and stamps move sideways to stay on screen. */
  shift: number;
}

/** A moment being shown, with where it happens on screen (measured when it starts). */
interface Active {
  m: Moment;
  at: Point | null;
  to?: Point | null;
  where?: Point | null;
  label?: string;
}

function visible(el: Element): boolean {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && (el as HTMLElement).offsetParent !== null;
}

function centreOf(selector: string, root: ParentNode = document): Point | null {
  const el = [...root.querySelectorAll(selector)].find(visible);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  // Keep words and stamps on screen when the tile is at the edge of a phone's screen.
  const margin = Math.min(70, window.innerWidth / 6);
  const x = r.left + r.width / 2;
  const lx = Math.min(Math.max(x, margin), window.innerWidth - margin);
  return { x, y: r.top + r.height / 2, w: r.width, h: r.height, shift: lx - x };
}

const tileSel = (i: number) => `.board [data-tile="${i}"]`;
const playerSel = (id: string) => `[data-player="${id}"]`;

/** Plays a CSS animation class on a tile or player card once (removed when it ends). */
function pulse(selector: string, cls: string): void {
  for (const el of document.querySelectorAll(selector)) {
    if (!visible(el)) continue;
    el.classList.remove(cls);
    // Restart the animation if it was already playing.
    void (el as HTMLElement).offsetWidth;
    el.classList.add(cls);
    const done = () => {
      el.classList.remove(cls);
      el.removeEventListener("animationend", done);
    };
    el.addEventListener("animationend", done);
    setTimeout(done, 2000);
  }
}

const SOUND: Partial<Record<Moment["kind"], (m: Moment) => SoundName>> = {
  dice: (m) => (m.kind === "dice" && m.doubles ? "doubles" : "dice"),
  step: () => "step",
  buy: () => "buy",
  sold: () => "sold",
  rent: () => "rent",
  pay: () => "pay",
  salary: () => "salary",
  jailed: () => "jail",
  freed: () => "freed",
  card: () => "card",
  build: (m) =>
    m.kind === "build" && !m.up ? "sell" : m.kind === "build" && m.hotel ? "hotel" : "build",
  mortgage: (m) => (m.kind === "mortgage" && m.mortgaged ? "mortgage" : "unmortgage"),
  returned: () => "returned",
  deal: () => "deal",
  bankrupt: () => "bankrupt",
  win: () => "win",
};

export function Moments({
  snap,
  reducedMotion,
  mine,
  localAlerts,
  onResults,
}: {
  snap: Snapshot;
  reducedMotion: boolean;
  /** Whether a player plays on this device (for vibrations and the turn chime). */
  mine: (player: string) => boolean;
  /** Local games: chime when a person here must act (online games have their own alerts). */
  localAlerts: boolean;
  onResults: () => void;
}) {
  const [active, setActive] = useState<Active[]>([]);
  const seen = useRef(0);
  const s = snap.display;

  // New live moments: play their sound, vibrate for this device's players, and show them.
  useEffect(() => {
    const fresh = snap.moments.filter((m) => m.id > seen.current);
    const last = snap.moments.at(-1);
    if (last) seen.current = Math.max(seen.current, last.id);
    const live = fresh.filter((m) => m.live);
    if (live.length === 0) return;
    // Several sounds at once (a bankruptcy returns many tiles) play once each.
    const sounds = new Set<SoundName>();
    for (const m of live) {
      const sound = SOUND[m.kind]?.(m);
      if (sound) sounds.add(sound);
    }
    for (const sound of sounds) play(sound);
    for (const m of live) {
      if (m.kind === "rent" && mine(m.from)) buzz("rent");
      if (m.kind === "jailed" && mine(m.player)) buzz("jail");
    }
    const shown = live.flatMap((m): Active[] => {
      if (MOMENT_MS[m.kind] === 0) return [];
      return [measure(m, snap)];
    });
    if (!reducedMotion) for (const m of live) animateInPlace(m);
    if (shown.length === 0) return;
    setActive((prev) => [...prev, ...shown].slice(-16));
    for (const a of shown) {
      setTimeout(
        () => setActive((prev) => prev.filter((x) => x.m.id !== a.m.id)),
        MOMENT_MS[a.m.kind],
      );
    }
    // Only new moments matter: snap.moments changes whenever one is added.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap.moments]);

  // Local games: a chime (and a buzz) when a person here must act after someone else did.
  // With several people at the device, it rings when the "Pass to …" screen comes up.
  const turnKey = (() => {
    const actor = snap.handover ?? snap.human?.actor;
    if (!localAlerts || !actor || snap.animating) return null;
    const c = snap.committed;
    const offer = c.trades.find((t) => t.to === actor);
    if (offer && c.turn.player !== actor) return `offer:${offer.id}`;
    return `turn:${c.round}:${c.turn.player}:${actor}:${c.turn.phase.kind === "auction" ? "bid" : ""}`;
  })();
  const lastTurn = useRef<string | null>(null);
  useEffect(() => {
    if (!turnKey || turnKey === lastTurn.current) return;
    const first = lastTurn.current === null;
    lastTurn.current = turnKey;
    if (first) return; // not on opening the game
    play(turnKey.startsWith("offer:") ? "offer" : "turn");
    buzz("turn");
  }, [turnKey]);

  // Skip animation (or a jump to a snapshot) cuts everything short; timers tidy up the list.
  const showing = active.filter((a) => a.m.id >= snap.momentCut || a.m.kind === "win");
  if (showing.length === 0) return null;
  return (
    <div className={`moments${reducedMotion ? " still" : ""}`} aria-hidden="true">
      {showing.map((a) => (
        <MomentView
          key={a.m.id}
          a={a}
          state={s}
          reducedMotion={reducedMotion}
          onResults={onResults}
        />
      ))}
    </div>
  );
}

/** Where a moment happens on screen, and its words. */
function measure(m: Moment, snap: Snapshot): Active {
  const s = snap.display;
  switch (m.kind) {
    case "dice":
      return { m, at: centreOf(".stage .dice") ?? centreOf(".board .centre"), label: "Doubles!" };
    case "buy":
    case "sold":
    case "build":
    case "returned":
      return { m, at: centreOf(tileSel(m.tile)), label: m.kind === "sold" ? "Sold!" : "" };
    case "mortgage":
      return { m, at: centreOf(tileSel(m.tile)), label: m.mortgaged ? "Mortgaged" : "Paid off" };
    case "rent": {
      // Coins fly from the payer's card to the owner's card; the amount bubbles up where the
      // payer landed (the cards show their own +/− amounts).
      const tile = s.players.find((p) => p.id === m.from)?.position ?? 0;
      return {
        m,
        at: centreOf(playerSel(m.from)),
        to: centreOf(playerSel(m.to)),
        where: centreOf(tileSel(tile)),
        label: `Rent ${money(s, m.amount)}`,
      };
    }
    case "pay": {
      const tile = s.players.find((p) => p.id === m.player)?.position ?? 0;
      return { m, at: centreOf(tileSel(tile)), label: `−${money(s, m.amount)}` };
    }
    case "salary":
      return { m, at: centreOf(tileSel(0)), label: `+${money(s, m.amount)}` };
    case "jailed":
    case "freed": {
      const jail = s.config.map.tiles.findIndex((t) => t.kind === "jail");
      return {
        m,
        at: centreOf(`${tileSel(jail)} .cell`) ?? centreOf(tileSel(jail)),
        label: m.kind === "jailed" ? "Jail!" : "Free!",
      };
    }
    case "bankrupt":
      return { m, at: centreOf(playerSel(m.player)), label: "Bankrupt" };
    case "win":
      return { m, at: null };
    default:
      return { m, at: null };
  }
}

/** Animations on the board's own elements (a tile popping, a card shaking). */
function animateInPlace(m: Moment): void {
  switch (m.kind) {
    case "buy":
    case "sold":
      pulse(tileSel(m.tile), "fx-pop");
      break;
    case "build":
      pulse(tileSel(m.tile), m.up ? "fx-build" : "fx-shrink");
      break;
    case "mortgage":
      pulse(tileSel(m.tile), m.mortgaged ? "fx-thump" : "fx-pop");
      break;
    case "returned":
      pulse(tileSel(m.tile), "fx-flip");
      break;
    case "jailed":
      pulse(playerSel(m.player), "fx-shake");
      break;
    case "bankrupt":
      pulse(playerSel(m.player), "fx-out");
      break;
    case "rent":
      pulse(playerSel(m.to), "fx-glow");
      break;
    case "salary":
      pulse(playerSel(m.player), "fx-glow");
      break;
    default:
  }
}

const at = (p: Point | null | undefined): CSSProperties =>
  p
    ? ({
        "--x": `${p.x}px`,
        "--y": `${p.y}px`,
        "--w": `${p.w}px`,
        "--h": `${p.h}px`,
        "--shift": `${p.shift}px`,
      } as CSSProperties)
    : {};

/** Pseudo-random but stable per moment, so a re-render doesn't reshuffle confetti. */
function rand(seed: number, k: number): number {
  const x = Math.sin(seed * 9301 + k * 49297) * 233280;
  return x - Math.floor(x);
}

function Confetti({ id, count, colors }: { id: number; count: number; colors: string[] }) {
  return (
    <>
      {Array.from({ length: count }, (_, k) => (
        <i
          key={k}
          className="confetto"
          style={
            {
              "--dx": `${(rand(id, k) - 0.5) * 2}`,
              "--dy": `${rand(id, k + 99)}`,
              "--rot": `${Math.round(rand(id, k + 7) * 720 - 360)}deg`,
              "--delay": `${Math.round(rand(id, k + 3) * 120)}ms`,
              background: colors[k % colors.length],
            } as CSSProperties
          }
        />
      ))}
    </>
  );
}

const PARTY = ["#ff6b6b", "#ffd43b", "#51cf66", "#4dabf7", "#cc5de8", "#ff922b"];

function MomentView({
  a,
  state,
  reducedMotion,
  onResults,
}: {
  a: Active;
  state: estates.EstatesState;
  reducedMotion: boolean;
  onResults: () => void;
}) {
  const m = a.m;
  if (m.kind === "win")
    return <Win m={m} state={state} still={reducedMotion} onResults={onResults} />;
  if (!a.at) return null;
  switch (m.kind) {
    case "dice":
      if (!m.doubles) return null;
      return (
        <div className="fx fx-doubles" style={at(a.at)}>
          {!reducedMotion && <Confetti id={m.id} count={10} colors={PARTY} />}
          <span className="fx-word">{a.label}</span>
        </div>
      );
    case "buy": {
      const color = playerColor(state.players, m.player);
      return (
        <div className="fx fx-buy" style={at(a.at)}>
          {reducedMotion ? (
            <span className="fx-word small">Bought</span>
          ) : (
            <Confetti id={m.id} count={14} colors={[color, "#ffd43b", "#ffffff"]} />
          )}
        </div>
      );
    }
    case "sold":
    case "mortgage":
      return (
        <div className={`fx fx-stamp${m.kind === "sold" ? " sold" : ""}`} style={at(a.at)}>
          <span className="stamp-mark">{a.label}</span>
        </div>
      );
    case "rent":
      return (
        <>
          {!reducedMotion && a.to && (
            <div
              className="fx fx-coins"
              style={
                {
                  ...at(a.at),
                  "--tx": `${a.to.x - a.at.x}px`,
                  "--ty": `${a.to.y - a.at.y}px`,
                } as CSSProperties
              }
            >
              {[0, 1, 2, 3, 4, 5].map((k) => (
                <i key={k} className="coin" style={{ "--k": k } as CSSProperties} />
              ))}
            </div>
          )}
          <div className="fx fx-bubble" style={at(a.where ?? a.to ?? a.at)}>
            <span className="fx-word small">{a.label}</span>
          </div>
        </>
      );
    case "pay":
      return (
        <div className="fx fx-bubble out" style={at(a.at)}>
          <span className="fx-word small">{a.label}</span>
        </div>
      );
    case "salary":
      return (
        <div className="fx fx-salary" style={at(a.at)}>
          {!reducedMotion && <i className="rays" />}
          <span className="fx-word">{a.label}</span>
        </div>
      );
    case "jailed":
    case "freed":
      return (
        <div className={`fx fx-bars ${m.kind}`} style={at(a.at)}>
          <span className="bars">
            {[0, 1, 2, 3].map((k) => (
              <i key={k} />
            ))}
          </span>
          <span className="fx-word small">{a.label}</span>
        </div>
      );
    case "bankrupt":
      return (
        <div className="fx fx-bubble out" style={at(a.at)}>
          <span className="fx-word small">{a.label}</span>
        </div>
      );
    default:
      return null;
  }
}

function Win({
  m,
  state,
  still,
  onResults,
}: {
  m: Extract<Moment, { kind: "win" }>;
  state: estates.EstatesState;
  still: boolean;
  onResults: () => void;
}) {
  const winner = m.player ? state.players.find((p) => p.id === m.player) : undefined;
  const colors = winner ? [playerColor(state.players, winner.id), ...PARTY] : PARTY;
  return (
    <div className="fx-win">
      {!still && (
        <div className="confetti-storm">
          <Confetti id={m.id} count={60} colors={colors} />
        </div>
      )}
      <div className="win-card">
        <Trophy className="trophy" aria-hidden="true" />
        {winner && (
          <span className="win-piece">
            <PieceIcon
              piece={playerPiece(state.players, winner.id)}
              color={playerColor(state.players, winner.id)}
              label=""
              decorative
            />
          </span>
        )}
        <p className="win-title">{winner ? `${winner.name} wins!` : "It's a tie!"}</p>
        <button type="button" className="button primary" onClick={onResults}>
          See the standings
        </button>
      </div>
    </div>
  );
}
