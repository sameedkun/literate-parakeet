import { estates } from "@game/engine";
import {
  ArrowLeftRight,
  Menu as MenuIcon,
  MessageCircle,
  Pause,
  Play,
  SkipForward,
  Users,
} from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";
import { navigate, setLeaveGuard } from "../app/router";
import { Autosaver, describeSave, saveRecord, saves, storageWorks } from "../app/saves";
import { currentGame, setCurrentGame } from "../app/session";
import { getSettings, updateSettings, useSettings } from "../app/settings";
import type { Speed } from "../game/animation";
import type { MomentKind } from "../game/moments";
import { money } from "../game/format";
import {
  GameStore,
  stageCaption,
  type GameParams,
  type GameSource,
  type Snapshot,
} from "../game/store";
import { ActionPanel } from "./ActionPanel";
import { PieceIcon } from "./art/Pieces";
import { TileIcon } from "./art/TileIcon";
import { Board } from "./Board";
import { Inspector } from "./Inspector";
import { Owners } from "./Owners";
import { Log } from "./Log";
import { HelpSheet, HintBanner } from "./Help";
import { nextHint } from "../game/hints";
import { Moments } from "./Moments";
import { GameMenu, GameOver, Handover, LeaveGame, ManageSheet } from "./Overlays";
import { OfferDialog } from "./OfferDialog";
import { TradeFeed } from "./TradeFeed";
import { TradeSheet } from "./TradeSheet";
import { PlayerList, PlayerStrip } from "./Players";
import { SoundButton } from "./SoundButton";
import { Stage } from "./Stage";
import { inkOn, playerColor, playerPiece, setTokens } from "./theme";
import "./screen.css";

const SIDE_TABS = [
  ["log", "What happened"],
  ["trades", "Trades"],
  ["chat", "Chat"],
] as const;

/** Below this width the inspector opens as a sheet instead of a side panel. */
const SHEET_QUERY = "(max-width: 1399px)";
/**
 * Below this width the side panel (with the log and chat tabs) is hidden and chat opens as a sheet
 * from the event row instead (screen.css: the one-column layout).
 */
const CHAT_SHEET_QUERY = "(max-width: 1199px)";

/** Elements that take typed text: single-key shortcuts leave keys pressed in them alone. */
const TYPING_FIELDS =
  'textarea, select, [contenteditable], input:not([type="radio"], [type="checkbox"], [type="range"], [type="button"])';

const SPEEDS: { id: Speed; label: string }[] = [
  { id: "relaxed", label: "Relaxed" },
  { id: "normal", label: "Normal" },
  { id: "fast", label: "Fast" },
  { id: "instant", label: "Instant" },
];

function randomSeed(): string {
  return Math.random().toString(36).slice(2, 8);
}

/** `/game?seed=…` watches a bot-only game; plain `/game` plays the game set up on /new. */
function sourceFromUrl(): GameSource | null {
  const q = new URLSearchParams(window.location.search);
  if (!q.has("seed")) return currentGame();
  const players = Number(q.get("players") ?? 4);
  const mapId = q.get("map") ?? "classic";
  const presetId = q.get("preset") ?? "classic";
  return {
    params: {
      seed: q.get("seed") ?? randomSeed(),
      players: Number.isInteger(players) && players >= 2 && players <= 8 ? players : 4,
      mapId: estates.BUILT_IN_MAPS[mapId] ? mapId : "classic",
      presetId: estates.getPreset(presetId) ? presetId : "classic",
    },
  };
}

/**
 * Development only: `?at=N` plays the first N actions at once and pauses there, so a position
 * can be reviewed (and screenshotted) exactly.
 */
function startAt(): number | null {
  if (!import.meta.env.DEV) return null;
  const at = Number(new URLSearchParams(window.location.search).get("at"));
  return Number.isInteger(at) && at > 0 ? at : null;
}

function writeUrl(p: GameParams) {
  const q = new URLSearchParams(window.location.search);
  q.set("seed", p.seed);
  q.set("players", String(p.players));
  q.set("map", p.mapId);
  q.set("preset", p.presetId);
  window.history.replaceState(null, "", `${window.location.pathname}?${q.toString()}`);
}

export function useMedia(query: string): boolean {
  const [match, setMatch] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = () => setMatch(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [query]);
  return match;
}

function createStore(source: GameSource, reducedMotion: boolean): GameStore {
  const { botSpeed, handover } = getSettings();
  const store = new GameStore(source, { reducedMotion, speed: botSpeed, handoverMode: handover });
  const at = startAt();
  if (at !== null) {
    store.runSync(at);
    store.pause();
  }
  return store;
}

/**
 * What an online game adds to the game screen (built by the room screen): the server's store,
 * connection and clock indicators, chat, and its own menu and results.
 */
export interface OnlineGame {
  store: GameStore;
  /** The player on this device (null when watching). */
  you: string | null;
  /** Top bar: what this game is (room code, board, rules). */
  info: string;
  /** Top bar: the way out of the room (asks first while the player is still in the game). */
  exit: { label: string; onClick: () => void };
  /** Next to each player's name: connection and clock. */
  badge: (playerId: string) => ReactNode;
  /** Above this player's buttons while it's their move: the time they have left. */
  clock: ReactNode;
  chat: ReactNode;
  /** Chat messages not seen yet (shown on the Chat tab). */
  unread: number;
  onChatSeen: () => void;
  menu: (close: () => void, openHelp: () => void) => ReactNode;
  results: ReactNode;
  /** Connection problems and refusals, over the screen. */
  banner: ReactNode;
  /** Quick reactions: a row of buttons (desktop) and a button with a tray (phones); null if off. */
  reactions: { bar: ReactNode; tray: ReactNode } | null;
}

/**
 * The game screen. Without a game in hand (after a reload, or Back then Forward) it continues the
 * saved game; with none to continue, it goes back to the start.
 */
export function GameScreen() {
  const [source, setSource] = useState(sourceFromUrl);
  useEffect(() => {
    if (source) return;
    let live = true;
    saves()
      .load()
      .catch(() => null)
      .then((record) => {
        if (!live) return;
        const info = record && describeSave(record);
        if (info?.ok) {
          setSource({ setup: info.record.setup, tokens: info.record.tokens, log: info.record.log });
        } else navigate("/", { replace: true });
      });
    return () => {
      live = false;
    };
  }, [source]);
  useEffect(() => () => setCurrentGame(null), []);
  return source ? <Game source={source} /> : null;
}

/**
 * Autosave (proposal 0002 §2): a game set up on this device is saved after every action, and the
 * save is deleted when the game ends. Bot-only games watched from Home aren't saved. Returns
 * whether saving works (null until known) and the saver.
 */
function useAutosave(store: GameStore, enabled: boolean) {
  const [works, setWorks] = useState<boolean | null>(null);
  const [saver] = useState(() =>
    enabled
      ? new Autosaver(
          saves(),
          () => {
            const snap = store.getSnapshot();
            return saveRecord(snap.setup, store.actionLog, snap.tokens, Date.now());
          },
          () => setWorks(false),
        )
      : null,
  );
  useEffect(() => {
    if (!saver) return;
    let live = true;
    storageWorks().then((ok) => live && setWorks(ok));
    let saved = -1;
    let setup: object | null = null;
    const onChange = () => {
      const snap = store.getSnapshot();
      if (snap.committed.result) {
        if (saved !== -2) void saver.clear();
        saved = -2;
        return;
      }
      if (snap.actions === saved && snap.setup === setup) return;
      saved = snap.actions;
      setup = snap.setup;
      saver.request();
    };
    onChange();
    const unsubscribe = store.subscribe(onChange);
    const flush = () => void saver.flush();
    window.addEventListener("pagehide", flush);
    return () => {
      live = false;
      unsubscribe();
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [store, saver]);
  return { works, saver };
}

export function Game({ source, online }: { source?: GameSource; online?: OnlineGame }) {
  const settings = useSettings();
  const reducedMotion =
    useMedia("(prefers-reduced-motion: reduce)") || settings.motion === "reduced";
  const sheetLayout = useMedia(SHEET_QUERY);
  const chatInSheet = useMedia(CHAT_SHEET_QUERY);
  const [store] = useState(() => {
    if (online) return online.store;
    if (!source) throw new Error("A local game needs a source");
    return createStore(source, reducedMotion);
  });
  const snap = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const autosave = useAutosave(
    store,
    !online && !!source && !("params" in source) && startAt() === null,
  );
  const [selected, setSelected] = useState<number | null>(null);
  const [sheet, setSheet] = useState<
    "log" | "tile" | "chat" | "owners" | "trades" | "watch" | null
  >(null);
  /** "Who owns what" opened from a player's card starts at that player. */
  const [ownersFor, setOwnersFor] = useState<string | null>(null);
  const openOwners = (playerId: string | null = null) => {
    setOwnersFor(playerId);
    setSheet("owners");
  };
  const [sideTab, setSideTab] = useState<"log" | "trades" | "chat">("log");
  const chatOpen = (sheet === "chat" && chatInSheet) || (sideTab === "chat" && !chatInSheet);
  const onChatSeen = online?.onChatSeen;
  useEffect(() => {
    if (chatOpen && online?.unread) onChatSeen?.();
  }, [chatOpen, online?.unread, onChatSeen]);
  const [overlay, setOverlay] = useState<"manage" | "trade" | "menu" | "results" | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [counter, setCounter] = useState<estates.TradeOffer | undefined>(undefined);
  setTokens(snap.tokens);
  const openTrade = (offer?: estates.TradeOffer) => {
    setCounter(offer);
    setOverlay("trade");
  };
  // A trade offer for the player at this device opens over the board until answered or put off.
  const [offerLater, setOfferLater] = useState<number | null>(null);
  const incoming =
    snap.human && !snap.animating && !snap.handover && !snap.awaitingContinue
      ? snap.committed.trades.find(
          (t) =>
            t.to === snap.human?.actor &&
            snap.human.legal.some((l) => l.type === "acceptTrade" || l.type === "rejectTrade"),
        )
      : undefined;
  const openOffers = snap.trades.filter((t) => t.outcome === "open").length;
  const offerOpen = !!incoming && !overlay && !sheet && offerLater !== incoming.id;

  const isOnline = !!online;
  useEffect(() => {
    store.start();
    // An online game's store belongs to its room session, which disposes of it.
    return () => {
      if (!isOnline) store.dispose();
    };
  }, [store, isOnline]);
  useEffect(() => store.setReducedMotion(reducedMotion), [store, reducedMotion]);
  useEffect(() => {
    // Development only: `window.wayplayMoment({ kind: "buy", player: "p1", tile: 1 })` shows a
    // moment on demand, to check how each one looks and sounds.
    if (!import.meta.env.DEV) return;
    const w = window as unknown as { wayplayMoment?: (m: MomentKind) => void };
    w.wayplayMoment = (m) => store.previewMoment(m);
    return () => {
      delete w.wayplayMoment;
    };
  }, [store]);
  useEffect(() => {
    // Online games have one player per device: never a handover.
    if (!isOnline) store.setHandoverMode(settings.handover);
  }, [store, settings.handover, isOnline]);
  useEffect(() => {
    // Starting a game earns the install note on Home (proposal 0002 §6).
    const playing = isOnline || (!!source && !("params" in source));
    if (playing && !getSettings().playedOnce) updateSettings({ playedOnce: true });
  }, [source, isOnline]);
  useEffect(() => {
    if (snap.params) writeUrl(snap.params);
  }, [snap.params]);

  const s = snap.display;
  const map = s.config.map;
  const watching = snap.params !== null;
  const humans = snap.setup.seats.filter((x) => !x.isBot).length;
  const presetId = snap.setup.config.presetId;
  const preset = presetId ? (estates.getPreset(presetId)?.name ?? presetId) : "custom";
  const here = s.players.find((p) => p.id === s.turn.player)?.position ?? 0;
  const focusTile = selected ?? here;
  const over = !!snap.committed.result && !snap.animating;
  // Ended from the menu: standings shown, the game stops (a rematch's new setup clears it).
  const [endedSetup, setEndedSetup] = useState<object | null>(null);
  const endedEarly = endedSetup === snap.setup;
  const finished = over || endedEarly;

  // A speed-die choice for a human: the board marks where each option lands.
  const reachable = (() => {
    const legal = snap.animating ? [] : (snap.human?.legal ?? []);
    const from = s.players.find((p) => p.id === snap.human?.actor)?.position ?? 0;
    return legal.flatMap((a) =>
      a.type === "chooseShortcut"
        ? a.steps.map((n) => (from + n) % map.tiles.length)
        : a.type === "chooseDestination"
          ? a.tiles
          : [],
    );
  })();

  // The menu pauses bots and animations while it's open; closing it resumes, if it paused.
  const menuPaused = useRef(false);
  const openMenu = () => {
    menuPaused.current = !snap.paused;
    if (!snap.paused) store.pause();
    setOverlay("menu");
  };
  const closeMenu = () => {
    setOverlay(null);
    if (menuPaused.current) store.resume();
    menuPaused.current = false;
  };
  const endEarly = () => {
    menuPaused.current = false;
    store.pause();
    setEndedSetup(snap.setup);
    setOverlay("results");
    void autosave.saver?.clear();
  };
  const saveAndExit = async () => {
    await autosave.saver?.flush();
    navigate("/");
  };
  /** Where "Leave game" goes from the Home button, rather than where Back was going. */
  const HOME = "#home";

  // Where the browser blocks storage, leaving a game with humans in it loses it: ask first
  // (reload, close, Back). Elsewhere the game is saved after every action.
  const unsaved = autosave.works === false && humans > 0 && !snap.committed.result && !endedEarly;
  const [leavingTo, setLeavingTo] = useState<string | null>(null);
  // Top bar: always a way out. Watching bots just stops; a game here is saved first (or, where
  // it can't be saved, the player is asked); online, the room decides (leave or quit).
  const exit = online
    ? online.exit
    : watching
      ? { label: "Stop watching", onClick: () => navigate("/") }
      : {
          label: "Home",
          onClick: () => (unsaved ? setLeavingTo(HOME) : void saveAndExit()),
        };
  useEffect(() => {
    if (!unsaved) return;
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onUnload);
    setLeaveGuard({
      path: window.location.pathname + window.location.search,
      onBlocked: setLeavingTo,
    });
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      setLeaveGuard(null);
    };
  }, [unsaved]);

  // Keyboard (proposal 0002 §8): Esc closes dialogs; R roll, B buy, A auction, E end turn,
  // T trade, M manage, O who owns what, unless Settings turns single-key shortcuts off. The trade
  // dialog handles its own Esc.
  // Re-bound on every render (cheap), so the handler always sees the current game.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (helpOpen) setHelpOpen(false);
        else if (sheet) setSheet(null);
        else if (overlay === "manage") setOverlay(null);
        else if (overlay === "menu") closeMenu();
        return;
      }
      if (!settings.shortcuts || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const el = e.target as HTMLElement | null;
      // Typing fields keep their keys; a focused radio or checkbox (the speed buttons) doesn't.
      if (el?.closest(TYPING_FIELDS)) return;
      if (e.key === "?" && !overlay && !sheet) {
        e.preventDefault();
        setHelpOpen((open) => !open);
        return;
      }
      if (helpOpen) return;
      if (e.key.toLowerCase() === "o" && !overlay && !sheet) {
        e.preventDefault();
        openOwners();
        return;
      }
      if (overlay || sheet || !snap.human || snap.animating || snap.handover) return;
      const legal = snap.human.legal;
      const has = (type: estates.LegalAction["type"]) => legal.some((l) => l.type === type);
      const run = (action: estates.EstatesAction) => {
        e.preventDefault();
        store.act(action);
      };
      switch (e.key.toLowerCase()) {
        case "r":
          if (has("roll")) run({ type: "roll" });
          break;
        case "b":
          if (has("buy")) run({ type: "buy" });
          break;
        case "a":
          if (has("decline")) run({ type: "decline" });
          break;
        case "e":
          if (has("endTurn") && !has("roll")) run({ type: "endTurn" });
          break;
        case "t":
          if (has("proposeTrade")) {
            e.preventDefault();
            openTrade();
          }
          break;
        case "m":
          if (["build", "sellBuilding", "mortgage", "unmortgage"].some((t) => has(t as never))) {
            e.preventDefault();
            setOverlay("manage");
          }
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const selectTile = (tile: number) => {
    setSelected(tile === selected ? null : tile);
    if (sheetLayout) setSheet("tile");
  };
  /** From "Who owns what": show that lot's card (a sheet on smaller screens, the side panel on large). */
  const showTile = (tile: number) => {
    setSelected(tile);
    setSheet(sheetLayout ? "tile" : null);
  };
  const newWatch = (patch: Partial<GameParams>) => {
    if (!snap.params) return;
    setSelected(null);
    setSheet(null);
    store.newGame({ ...snap.params, seed: randomSeed(), ...patch });
  };

  const speed = (where: string) => (
    <fieldset className="speed">
      <legend className="visually-hidden">Bot speed</legend>
      {SPEEDS.map((sp) => (
        <label key={sp.id} className={snap.speed === sp.id ? "on" : ""}>
          <input
            type="radio"
            name={`speed-${where}`}
            value={sp.id}
            checked={snap.speed === sp.id}
            onChange={() => {
              store.setSpeed(sp.id);
              updateSettings({ botSpeed: sp.id });
            }}
          />
          {sp.label}
        </label>
      ))}
    </fieldset>
  );

  // Desktop: the controls under the player list.
  const controls = (
    <div className="controls">
      {/* Watching bots, pausing is the screen's primary action; with humans, theirs is.
          Once the game is over there is nothing to pause, skip or speed up. */}
      {!finished && !online && (
        <button
          type="button"
          className={`button${watching ? " primary" : ""}`}
          onClick={() => (snap.paused ? store.resume() : store.pause())}
        >
          {snap.paused ? "Resume" : "Pause"}
        </button>
      )}
      {!finished && (
        <button
          type="button"
          className="button"
          onClick={() => store.skip()}
          disabled={!snap.animating}
        >
          Skip animation
        </button>
      )}
      {!watching && (
        <button
          type="button"
          className="button"
          onClick={online ? () => setOverlay("menu") : openMenu}
        >
          Menu
        </button>
      )}
      {!finished && speed("desk")}
    </div>
  );

  // Phones and tablets: one compact row of icon buttons under the board. Speed and a new watch
  // game live in the menu, so the board and route cards keep the room.
  const dock = (
    <nav className="dock" aria-label="Game controls">
      {!finished && !online && (
        <button
          type="button"
          className={`dock-button${watching ? " primary" : ""}`}
          onClick={() => (snap.paused ? store.resume() : store.pause())}
        >
          {snap.paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
          <span>{snap.paused ? "Resume" : "Pause"}</span>
        </button>
      )}
      {!finished && (
        <button
          type="button"
          className="dock-button"
          aria-label="Skip animation"
          onClick={() => store.skip()}
          disabled={!snap.animating}
        >
          <SkipForward aria-hidden="true" />
          <span>Skip</span>
        </button>
      )}
      <button type="button" className="dock-button" onClick={() => openOwners()}>
        <Users aria-hidden="true" />
        <span>Owners</span>
      </button>
      <button type="button" className="dock-button" onClick={() => setSheet("trades")}>
        <ArrowLeftRight aria-hidden="true" />
        <span>Trades</span>
        {openOffers > 0 && (
          <span className="unread">
            {openOffers}
            <span className="visually-hidden"> open</span>
          </span>
        )}
      </button>
      {online && (
        <button type="button" className="dock-button" onClick={() => setSheet("chat")}>
          <MessageCircle aria-hidden="true" />
          <span>Chat</span>
          {online.unread > 0 && (
            <span className="unread">
              {online.unread}
              <span className="visually-hidden"> new</span>
            </span>
          )}
        </button>
      )}
      <button
        type="button"
        className="dock-button"
        onClick={online ? () => setOverlay("menu") : watching ? () => setSheet("watch") : openMenu}
      >
        <MenuIcon aria-hidden="true" />
        <span>Menu</span>
      </button>
    </nav>
  );

  const watchSettings = snap.params && (
    <form
      className="watch"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        newWatch({
          players: Number(f.get("players")),
          mapId: String(f.get("map")),
          presetId: String(f.get("preset")),
        });
      }}
    >
      <label>
        Bots{" "}
        <select name="players" defaultValue={snap.params.players} key={`p${snap.params.players}`}>
          {[2, 3, 4, 5, 6, 7, 8].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </label>
      <label>
        Board{" "}
        <select name="map" defaultValue={snap.params.mapId} key={`m${snap.params.mapId}`}>
          {Object.values(estates.BUILT_IN_MAPS).map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Rules{" "}
        <select name="preset" defaultValue={snap.params.presetId} key={`r${snap.params.presetId}`}>
          {estates.PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" className="button">
        New game
      </button>
    </form>
  );

  // The one primary action for the game's state: a human's move, or the results at the end.
  const hint =
    settings.hints && snap.human && !over && !snap.animating && !snap.handover && !overlay
      ? nextHint(snap.human.legal, settings.hintsSeen, {
          jailed: !!snap.committed.players.find((p) => p.id === snap.human?.actor)?.jail,
          shortcuts: settings.shortcuts,
        })
      : null;
  const actions = over ? (
    <div className="actions">
      <button type="button" className="button primary" onClick={() => setOverlay("results")}>
        See results
      </button>
    </div>
  ) : (
    <>
      {hint && (
        <HintBanner
          hint={hint}
          onGotIt={() => updateSettings({ hintsSeen: [...settings.hintsSeen, hint.id] })}
          onTurnOff={() => updateSettings({ hints: false })}
        />
      )}
      <ActionPanel
        snap={snap}
        store={store}
        onManage={() => setOverlay("manage")}
        onTrade={openTrade}
        offerOpen={offerOpen}
      />
    </>
  );

  const eventLine = (
    <button type="button" className="event-line" onClick={() => setSheet("log")}>
      <span className="event-text">{stageCaption(snap)}</span>
      <span className="event-more">Log</span>
    </button>
  );

  return (
    <div className="game" data-map={map.id}>
      <header className="topbar">
        <button type="button" className="button small topbar-exit" onClick={exit.onClick}>
          {exit.label}
        </button>
        <SoundButton />
        <h1 className="wordmark">WayPlay</h1>
        <p className="topbar-info">
          {online
            ? online.info
            : `${
                watching
                  ? `${s.players.length} bots`
                  : `${humans} ${humans === 1 ? "human" : "humans"}, ${s.players.length - humans} ${s.players.length - humans === 1 ? "bot" : "bots"}`
              }, ${map.name} board, ${preset} rules`}
        </p>
        {autosave.works === false && !watching && (
          <p className="topbar-warning" role="status">
            This game won't be saved: your browser is blocking storage.
          </p>
        )}
        <div className="topbar-wide">{watchSettings}</div>
      </header>

      <aside className="rail-players">
        <PlayerList snap={snap} badge={online?.badge} onOpen={openOwners} />
        {online?.reactions && <div className="rail-reactions">{online.reactions.bar}</div>}
        <p className="bank">
          {s.config.rules.freeParkingJackpot ? `Pot ${money(s, s.pot)}. ` : ""}Bank:{" "}
          {s.bank.houses ?? "unlimited"} houses, {s.bank.hotels ?? "unlimited"} hotels
        </p>
        <div className="rail-controls">{controls}</div>
      </aside>

      <div className="strip">
        <PlayerStrip
          snap={snap}
          reducedMotion={reducedMotion}
          badge={online?.badge}
          onOpen={openOwners}
        />
      </div>

      <main className="board-col">
        <Board
          state={s}
          currentPlayer={s.turn.player}
          trail={snap.trail}
          highlightTile={snap.highlightTile}
          reachable={reachable}
          selectedTile={selected}
          onSelectTile={selectTile}
        >
          <Stage
            snap={snap}
            acting={
              over || snap.awaitingContinue || (!!snap.human && !snap.animating && !snap.handover)
            }
          >
            {online && snap.human && !snap.animating && online.clock}
            {actions}
          </Stage>
        </Board>
        {snap.error && <p className="error">The game stopped: {snap.error}</p>}
      </main>

      <aside className="rail-side">
        <div className="side-inspector">
          <Inspector state={s} tile={focusTile} />
        </div>
        <div className="side-tabs" role="tablist" aria-label="Log, trades and chat">
          {SIDE_TABS.filter(([id]) => id !== "chat" || online).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`tab-${id}`}
              aria-selected={sideTab === id}
              aria-controls="panel-side"
              className={sideTab === id ? "on" : ""}
              onClick={() => setSideTab(id)}
            >
              {label}
              {id === "trades" && openOffers > 0 && sideTab !== "trades" && (
                <span className="unread">
                  {openOffers}
                  <span className="visually-hidden"> open</span>
                </span>
              )}
              {id === "chat" && online && online.unread > 0 && sideTab !== "chat" && (
                <span className="unread">
                  {online.unread}
                  <span className="visually-hidden"> new</span>
                </span>
              )}
            </button>
          ))}
        </div>
        {online && sideTab === "chat" ? (
          <div className="side-chat" id="panel-side" role="tabpanel" aria-labelledby="tab-chat">
            {!chatInSheet && online.chat}
          </div>
        ) : (
          <div
            className="log-scroll"
            id="panel-side"
            role="tabpanel"
            aria-labelledby={`tab-${sideTab}`}
          >
            {sideTab === "trades" ? (
              <TradeFeed state={s} trades={snap.trades} />
            ) : (
              <Log turns={snap.turns} players={s.players} />
            )}
          </div>
        )}
      </aside>

      <RouteCards snap={snap} onSelect={selectTile} />

      <div className="event-row">
        {eventLine}
        {online?.reactions?.tray}
      </div>

      <div className="phone-more">{dock}</div>
      {/* Phones: the move, last on the page and stuck to the bottom of the screen. */}
      <section className="phone-panel" aria-label="Your move">
        <div className="phone-actions">{actions}</div>
      </section>

      {sheet && (
        <div className="sheet-backdrop" onClick={() => setSheet(null)}>
          <div
            className="sheet"
            role="dialog"
            aria-modal="true"
            aria-label={
              {
                log: "Log",
                chat: "Chat",
                trades: "Trades",
                owners: "Who owns what",
                tile: "Tile",
                watch: "Speed and new game",
              }[sheet]
            }
            onClick={(e) => e.stopPropagation()}
          >
            <button type="button" className="button sheet-close" onClick={() => setSheet(null)}>
              Close
            </button>
            {sheet === "log" ? (
              <Log turns={snap.turns} players={s.players} />
            ) : sheet === "chat" ? (
              <div className="sheet-chat">{online?.chat}</div>
            ) : sheet === "trades" ? (
              <div className="sheet-trades">
                <TradeFeed state={s} trades={snap.trades} />
              </div>
            ) : sheet === "owners" ? (
              <Owners state={s} focusPlayer={ownersFor} onSelectTile={showTile} />
            ) : sheet === "watch" ? (
              <div className="sheet-watch">
                {!finished && (
                  <section>
                    <h3>Bot speed</h3>
                    {speed("sheet")}
                  </section>
                )}
                <section>
                  <h3>New game</h3>
                  {watchSettings}
                </section>
              </div>
            ) : (
              <Inspector state={s} tile={focusTile} />
            )}
          </div>
        </div>
      )}

      {overlay === "manage" && snap.human && (
        <ManageSheet snap={snap} store={store} onClose={() => setOverlay(null)} />
      )}
      {overlay === "trade" && snap.human && !snap.animating && (
        <TradeSheet
          key={counter?.id ?? "new"}
          snap={snap}
          store={store}
          counter={counter}
          onClose={() => setOverlay(null)}
        />
      )}
      {offerOpen && incoming && (
        <OfferDialog
          key={incoming.id}
          snap={snap}
          store={store}
          offer={incoming}
          clock={online?.clock}
          onCounter={openTrade}
          onLater={() => setOfferLater(incoming.id)}
        />
      )}
      {overlay === "menu" &&
        online &&
        online.menu(
          () => setOverlay(null),
          () => {
            setOverlay(null);
            setHelpOpen(true);
          },
        )}
      {overlay === "menu" && !online && (
        <GameMenu
          snap={snap}
          store={store}
          onClose={closeMenu}
          onEndGame={endEarly}
          onSaveAndExit={autosave.works === false ? null : saveAndExit}
          onHelp={() => {
            closeMenu();
            setHelpOpen(true);
          }}
          speed={chatInSheet && !finished ? speed("menu") : undefined}
        />
      )}
      {overlay === "results" && finished && online && online.results}
      {overlay === "results" && finished && !online && (
        <GameOver snap={snap} store={store} endedEarly={endedEarly && !over} />
      )}
      {helpOpen && <HelpSheet onClose={() => setHelpOpen(false)} />}
      {leavingTo !== null && (
        <LeaveGame
          onStay={() => setLeavingTo(null)}
          onLeave={() => {
            // Go where Back was going (or Home), and forget the game, so Forward can't restart it.
            setLeaveGuard(null);
            setCurrentGame(null);
            if (leavingTo === HOME) navigate("/");
            else window.history.back();
          }}
        />
      )}
      {snap.handover && !snap.animating && <Handover snap={snap} store={store} />}
      <Moments
        snap={snap}
        reducedMotion={reducedMotion}
        mine={(id) => (online ? online.you === id : store.isHuman(id))}
        localAlerts={!online}
        onResults={() => setOverlay("results")}
      />
      {online?.banner}

      <p className="visually-hidden" aria-live="polite">
        {snap.turns[0]?.lines.at(-1)?.text}
      </p>
    </div>
  );
}

/** Phones: the current player's tile and the next two, readable at full size. */
function RouteCards({ snap, onSelect }: { snap: Snapshot; onSelect: (tile: number) => void }) {
  const s = snap.display;
  const map = s.config.map;
  const start = s.players.find((p) => p.id === s.turn.player)?.position ?? 0;
  const stops = [0, 1, 2].map((k) => (start + k) % map.tiles.length);
  return (
    <ol className="route" aria-label="This tile and the next two">
      {stops.map((i) => {
        const t = map.tiles[i];
        const ps = s.properties[i];
        const group = t?.kind === "property" ? map.groups.find((g) => g.id === t.group) : undefined;
        const owner = ps?.owner ? s.players.find((p) => p.id === ps.owner) : undefined;
        const color = playerColor(s.players, owner?.id);
        return (
          <li
            key={i}
            className={`route-stop${i === start ? " here" : ""}`}
            style={
              {
                "--group": group?.color ?? "var(--corner)",
                "--on-group": group ? inkOn(group.color) : "var(--ink)",
              } as CSSProperties
            }
          >
            <button type="button" onClick={() => onSelect(i)}>
              <span className="route-band">
                <TileIcon map={map} index={i} className="route-icon" />
              </span>
              <span className="route-name">{t?.name}</span>
              <span className="route-meta">
                {ps?.mortgaged ? (
                  <span className="stamp">Mortgaged</span>
                ) : (
                  <span className="route-price num">
                    {t && "price" in t
                      ? money(s, t.price)
                      : t?.kind === "tax"
                        ? money(s, t.amount)
                        : ""}
                  </span>
                )}
                {owner && (
                  <span className="route-owner" style={{ background: color, color: inkOn(color) }}>
                    <PieceIcon
                      piece={playerPiece(s.players, owner.id)}
                      color={inkOn(color)}
                      label=""
                      decorative
                    />
                    {owner.name}
                  </span>
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
