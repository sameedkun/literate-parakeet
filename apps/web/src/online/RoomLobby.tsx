import { estates } from "@game/engine";
import { MAX_SEATS, MIN_SEATS, type RoomStateInfo, type SeatInfo } from "@game/server/protocol";
import { seatColors, startProblem } from "./seats";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { RULE_GROUPS, type RuleMeta } from "../game/rules-meta";
import { PieceIcon } from "../screen/art/Pieces";
import { PIECES, PLAYER_COLORS } from "../screen/theme";
import { RuleControl, TokenPicker } from "../screens/Setup";
import { cleanName, saveName } from "./identity";
import { Chat } from "./Chat";
import { QrCode } from "./QrCode";
import { formatLeft, useNow } from "./clock";
import type { OnlineSession, SessionView } from "./session";

type Rules = estates.RuleConfig;
type Tweaks = Partial<Rules>;

function parseTweaks(json: string): Tweaks {
  try {
    const parsed = JSON.parse(json) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Tweaks) : {};
  } catch {
    return {};
  }
}

export function inviteLink(code: string): string {
  return `${window.location.origin}/r/${code}`;
}

/**
 * The room before the game: who's in, the game's settings (the host changes them), ready and
 * start, and chat. Everyone sees the same seats; only the host gets the controls.
 */
export function RoomLobby({
  session,
  view,
  room,
  onLeave,
}: {
  session: OnlineSession;
  view: SessionView;
  room: RoomStateInfo;
  onLeave: () => void;
}) {
  const me = view.guestId;
  const isHost = !!me && room.hostId === me;
  const mySeat = room.seats.find((s) => s.guestId === me);
  const colors = seatColors(room.seats);
  const taken = room.seats.filter((s) => s.connection !== "").length;
  const problem = startProblem(room);
  const reconnecting = view.status !== "joined";
  const colorOf = (guestId: string) => {
    const seat = room.seats.find((s) => s.guestId === guestId);
    const i = seat ? colors.get(seat.seatId) : undefined;
    return i === undefined ? undefined : PLAYER_COLORS[i % PLAYER_COLORS.length];
  };

  return (
    <main className="room">
      <header className="setup-head room-head">
        <button type="button" className="button" onClick={onLeave}>
          Leave
        </button>
        <h1 className="setup-title">
          Room <span className="room-code">{room.code}</span>
        </h1>
        <Invite code={room.code} />
      </header>

      <div className="room-cols">
        <div className="room-main">
          <section className="setup-section" aria-labelledby="seats-h">
            <h2 id="seats-h">
              Players{" "}
              <span className="room-count num">
                {taken} of {room.seats.length}
              </span>
            </h2>
            <ol className="seat-rows">
              {room.seats.map((seat) => (
                <SeatRow
                  key={seat.seatId}
                  seat={seat}
                  color={colors.get(seat.seatId)}
                  room={room}
                  me={me}
                  isHost={isHost}
                  muted={view.muted.includes(seat.guestId)}
                  session={session}
                  colors={colors}
                  disabled={reconnecting}
                />
              ))}
            </ol>
          </section>

          <Settings session={session} room={room} isHost={isHost} taken={taken} />
        </div>

        <section className="setup-section room-chat" aria-labelledby="chat-h">
          <h2 id="chat-h">Chat</h2>
          <Chat
            session={session}
            messages={view.chat}
            me={me}
            colorOf={colorOf}
            disabled={reconnecting}
          />
        </section>
      </div>

      <footer className="setup-start room-start">
        {isHost ? (
          <>
            {problem && <p className="room-waiting">{problem}</p>}
            <button
              type="button"
              className="button primary big"
              disabled={!!problem || reconnecting}
              onClick={() => session.send("lobby:start", {})}
            >
              Start game
            </button>
          </>
        ) : mySeat ? (
          <>
            <p className="room-waiting">
              {mySeat.ready
                ? `Waiting for ${room.seats.find((s) => s.guestId === room.hostId)?.name ?? "the host"} to start.`
                : "Say you're ready when you are."}
            </p>
            <button
              type="button"
              className={`button big${mySeat.ready ? "" : " primary"}`}
              disabled={reconnecting}
              onClick={() => session.send("lobby:ready", { ready: !mySeat.ready })}
            >
              {mySeat.ready ? "Not ready" : "I'm ready"}
            </button>
          </>
        ) : null}
      </footer>
    </main>
  );
}

function Invite({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const link = inviteLink(code);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt("Copy this link and send it to your friends:", link);
    }
  };
  const [showQr, setShowQr] = useState(false);
  // Phones and some desktops have the system share sheet (WhatsApp, Messages…).
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const share = async () => {
    try {
      await navigator.share({
        title: "Join my WayPlay game",
        text: `Join my WayPlay game! Room ${code.toUpperCase()}:`,
        url: link,
      });
    } catch {
      // Closed without sharing (AbortError), or refused: nothing to do.
    }
  };
  return (
    <div className="invite">
      <span className="invite-link" title={link}>
        {link.replace(/^https?:\/\//, "")}
      </span>
      <button type="button" className="button" onClick={() => void copy()}>
        {copied ? "Link copied" : "Copy invite link"}
      </button>
      {canShare && (
        <button type="button" className="button" onClick={() => void share()}>
          Share
        </button>
      )}
      <button
        type="button"
        className="button"
        aria-expanded={showQr}
        onClick={() => setShowQr((v) => !v)}
      >
        {showQr ? "Hide QR code" : "QR code"}
      </button>
      {showQr && (
        <div className="invite-qr">
          <QrCode text={link} label={`QR code for the invite link to room ${code.toUpperCase()}`} />
          <p>Point a phone camera at this to join.</p>
        </div>
      )}
      <span className="visually-hidden" role="status">
        {copied ? "Invite link copied" : ""}
      </span>
    </div>
  );
}

function SeatRow({
  seat,
  color,
  room,
  me,
  isHost,
  muted,
  session,
  colors,
  disabled,
}: {
  seat: SeatInfo;
  color: number | undefined;
  room: RoomStateInfo;
  me: string | null;
  isHost: boolean;
  muted: boolean;
  session: OnlineSession;
  /** Every filled seat's token, for the pieces other players have. */
  colors: ReadonlyMap<string, number>;
  disabled: boolean;
}) {
  const [confirmKick, setConfirmKick] = useState(false);
  const [editing, setEditing] = useState(false);
  const now = useNow(500, seat.connection === "held");
  if (seat.connection === "") {
    return (
      <li className="seat-row empty">
        <span className="seat-piece" aria-hidden="true" />
        <span className="seat-name">Open seat</span>
        {isHost && (
          <span className="seat-actions">
            <button
              type="button"
              className="button small"
              onClick={() => session.send("lobby:bot", { seatId: seat.seatId, add: true })}
            >
              Add a bot
            </button>
          </span>
        )}
      </li>
    );
  }
  const mine = seat.guestId !== "" && seat.guestId === me;
  const host = seat.guestId !== "" && seat.guestId === room.hostId;
  const tags: ReactNode[] = [];
  if (mine) tags.push("You");
  if (host) tags.push("Host");
  if (seat.isBot) tags.push("Bot");
  const state = seat.isBot
    ? null
    : seat.connection === "held"
      ? `Reconnecting, ${formatLeft(Math.max(0, seat.holdEndsAt - now))}`
      : host || seat.ready
        ? "Ready"
        : "Not ready";
  const i = color ?? 0;
  return (
    <li
      className={`seat-row${seat.ready || host || seat.isBot ? " ready" : ""}`}
      style={{ "--who": PLAYER_COLORS[i % PLAYER_COLORS.length] } as CSSProperties}
    >
      {mine && !disabled ? (
        <TokenPicker
          value={i}
          onChange={(token) => session.setToken(token)}
          taken={
            new Map(
              room.seats
                .filter((x) => x.connection !== "" && x.seatId !== seat.seatId)
                .flatMap((x) => {
                  const t = colors.get(x.seatId);
                  return t === undefined ? [] : [[t, x.name] as const];
                }),
            )
          }
        />
      ) : (
        <span className="seat-piece">
          <PieceIcon
            piece={PIECES[i % PIECES.length] ?? "star"}
            color={PLAYER_COLORS[i % PLAYER_COLORS.length] ?? "#888"}
            label=""
            decorative
          />
        </span>
      )}
      {mine && editing ? (
        <NameEditor
          name={seat.name}
          onDone={(name) => {
            setEditing(false);
            if (name && name !== seat.name) {
              saveName(name);
              session.setName(name);
            }
          }}
        />
      ) : (
        <span className="seat-name">
          {seat.name}
          {tags.length > 0 && <span className="seat-tags"> ({tags.join(", ")})</span>}
          {mine && !disabled && (
            <button
              type="button"
              className="button small seat-rename"
              onClick={() => setEditing(true)}
            >
              Change name
            </button>
          )}
        </span>
      )}
      {state && <span className={`seat-pill seat-state${seat.ready ? " on" : ""}`}>{state}</span>}
      <span className="seat-actions">
        {isHost && seat.isBot && (
          <button
            type="button"
            className="button small"
            onClick={() => session.send("lobby:bot", { seatId: seat.seatId, add: false })}
          >
            Remove<span className="visually-hidden"> {seat.name}</span>
          </button>
        )}
        {!seat.isBot && !mine && (
          <button
            type="button"
            className="button small"
            aria-pressed={muted}
            onClick={() => session.setMuted(seat.guestId, !muted)}
          >
            {muted ? "Unmute" : "Mute"}
            <span className="visually-hidden"> {seat.name}</span>
          </button>
        )}
        {isHost && !seat.isBot && !mine && !confirmKick && (
          <button type="button" className="button small" onClick={() => setConfirmKick(true)}>
            Remove<span className="visually-hidden"> {seat.name}</span>
          </button>
        )}
        {confirmKick && (
          <span className="seat-confirm">
            <button
              type="button"
              className="button small danger"
              onClick={() => {
                setConfirmKick(false);
                session.kick(seat.guestId);
              }}
            >
              Remove {seat.name} from the room
            </button>
            <button type="button" className="button small" onClick={() => setConfirmKick(false)}>
              Cancel
            </button>
          </span>
        )}
      </span>
    </li>
  );
}

/** Your name in the lobby: Enter or leaving the field saves it, Escape keeps the old one. */
function NameEditor({ name, onDone }: { name: string; onDone: (name: string | null) => void }) {
  const [value, setValue] = useState(name);
  const done = useRef(false);
  const finish = (next: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(next);
  };
  return (
    <form
      className="seat-name seat-name-edit"
      onSubmit={(e) => {
        e.preventDefault();
        finish(cleanName(value) || null);
      }}
    >
      <input
        className="name-input"
        aria-label="Your name"
        value={value}
        maxLength={20}
        autoFocus
        autoComplete="nickname"
        onChange={(e) => setValue(e.target.value)}
        onBlur={() => finish(cleanName(value) || null)}
        onKeyDown={(e) => {
          if (e.key === "Escape") finish(null);
        }}
      />
      <button type="submit" className="button small" disabled={!cleanName(value)}>
        Save
      </button>
    </form>
  );
}

function Settings({
  session,
  room,
  isHost,
  taken,
}: {
  session: OnlineSession;
  room: RoomStateInfo;
  isHost: boolean;
  taken: number;
}) {
  const { settings } = room;
  const maps = Object.values(estates.BUILT_IN_MAPS);
  // The host's rule edits show at once and go to the server shortly after typing stops; the
  // server's settings win again as soon as they change.
  const [draft, setDraft] = useState<{ base: string; tweaks: Tweaks } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const tweaks =
    draft && draft.base === settings.tweaks ? draft.tweaks : parseTweaks(settings.tweaks);
  const base = estates.configFromPreset(settings.presetId, { mapId: settings.mapId }).rules;
  const rules: Rules = { ...base, ...tweaks };
  const custom = Object.keys(tweaks).some((k) => k !== "timers");
  const mapName = estates.BUILT_IN_MAPS[settings.mapId]?.name ?? settings.mapId;
  const presetName = estates.getPreset(settings.presetId)?.name ?? settings.presetId;
  const rest =
    estates.BUILT_IN_MAPS[settings.mapId]?.tiles.find((t) => t.kind === "freeParking")?.name ??
    "the rest corner";
  const named = (r: RuleMeta): RuleMeta => ({
    ...r,
    label: r.label.replace("{rest}", rest),
    hint: r.hint.replace("{rest}", rest),
  });

  const setRule = (key: keyof Rules, value: Rules[keyof Rules]) => {
    const next = Object.fromEntries(
      Object.entries({ ...tweaks, [key]: value }).filter(([k, v]) => base[k as keyof Rules] !== v),
    ) as Tweaks;
    setDraft({ base: settings.tweaks, tweaks: next });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(
      () => session.updateSettings({ tweaks: next as estates.RuleOverrides }),
      400,
    );
  };

  if (!isHost) {
    return (
      <section className="setup-section" aria-labelledby="settings-h">
        <h2 id="settings-h">Game</h2>
        <p className="room-summary">
          {mapName} board, {presetName} rules{custom ? " with changes" : ""},{" "}
          {settings.visibility === "public"
            ? "listed in Open rooms"
            : "only people with the link can join"}
          . The host chooses these.
        </p>
        {custom && (
          <details className="customise">
            <summary>See the rule changes</summary>
            <ul className="room-tweaks">
              {RULE_GROUPS.flatMap((g) => g.rules)
                .filter((r) => r.key in tweaks)
                .map((r) => (
                  <li key={r.key}>
                    {named(r).label}: {describeValue(rules[r.key], r)}
                  </li>
                ))}
            </ul>
          </details>
        )}
      </section>
    );
  }

  return (
    <section className="setup-section" aria-labelledby="settings-h">
      <h2 id="settings-h">Game</h2>

      <fieldset className="room-field">
        <legend>Board</legend>
        <div className="choice-row">
          {maps.map((m) => (
            <label key={m.id} className={`board-choice${settings.mapId === m.id ? " on" : ""}`}>
              <input
                type="radio"
                name="room-map"
                checked={settings.mapId === m.id}
                onChange={() => session.updateSettings({ mapId: m.id })}
              />
              <span className="board-swatches" aria-hidden="true">
                {m.groups.map((g) => (
                  <span key={g.id} style={{ background: g.color }} />
                ))}
              </span>
              <span className="board-choice-name">{m.name}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="room-field">
        <legend>Rules</legend>
        <div className="choice-row">
          {estates.PRESETS.map((p) => (
            <label
              key={p.id}
              className={`pill-choice${settings.presetId === p.id && !custom ? " on" : ""}`}
            >
              <input
                type="radio"
                name="room-preset"
                checked={settings.presetId === p.id && !custom}
                onChange={() =>
                  session.updateSettings({ presetId: p.id, mapId: settings.mapId, tweaks: {} })
                }
              />
              {p.name}
            </label>
          ))}
        </div>
        {custom && (
          <p className="custom-note">
            <span className="pill-choice on static">Custom (changed from {presetName})</span>
            <button
              type="button"
              className="link-button"
              onClick={() => session.updateSettings({ tweaks: {} })}
            >
              Reset to {presetName}
            </button>
          </p>
        )}
        <details className="customise">
          <summary>Customise rules</summary>
          {RULE_GROUPS.map((g) => (
            <fieldset key={g.title} className="rule-group">
              <legend>{g.title}</legend>
              {g.rules.map((r) => (
                <RuleControl
                  key={r.key}
                  meta={named(r)}
                  value={rules[r.key]}
                  onChange={(v) => setRule(r.key, v)}
                />
              ))}
            </fieldset>
          ))}
        </details>
      </fieldset>

      <fieldset className="room-field">
        <legend>Seats</legend>
        <span className="segmented" role="radiogroup" aria-label="Seats">
          {Array.from({ length: MAX_SEATS - MIN_SEATS + 1 }, (_, k) => k + MIN_SEATS).map((n) => (
            <label key={n} className={`${settings.seatCount === n ? "on" : ""}`}>
              <input
                type="radio"
                name="room-seats"
                checked={settings.seatCount === n}
                disabled={n < taken}
                onChange={() => session.updateSettings({ seatCount: n })}
              />
              {n}
            </label>
          ))}
        </span>
      </fieldset>

      <fieldset className="room-field">
        <legend>Who can join</legend>
        <span className="segmented" role="radiogroup" aria-label="Who can join">
          <label className={settings.visibility === "private" ? "on" : ""}>
            <input
              type="radio"
              name="room-visibility"
              checked={settings.visibility === "private"}
              onChange={() => session.updateSettings({ visibility: "private" })}
            />
            People with the link
          </label>
          <label className={settings.visibility === "public" ? "on" : ""}>
            <input
              type="radio"
              name="room-visibility"
              checked={settings.visibility === "public"}
              onChange={() => session.updateSettings({ visibility: "public" })}
            />
            Anyone can join
          </label>
        </span>
        <p className="setup-note">
          {settings.visibility === "public"
            ? "The room is listed in Open rooms until the game starts."
            : "Only people you send the link or code to can join."}
        </p>
      </fieldset>
      <p className="setup-note">Changing the game asks everyone to say they're ready again.</p>
    </section>
  );
}

function describeValue(value: unknown, meta: RuleMeta): string {
  if (meta.kind === "toggle") return value ? "on" : "off";
  if (value === null) return "off";
  if (typeof value === "number") return meta.percent ? `${Math.round(value * 100)}%` : `${value}`;
  return String(value);
}
