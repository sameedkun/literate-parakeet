import { estates } from "@game/engine";
import type { RoomStateInfo } from "@game/server/protocol";
import { useCallback, useEffect, useState, useSyncExternalStore, type CSSProperties } from "react";
import { navigate, setLeaveGuard } from "../app/router";
import { money, tileName } from "../game/format";
import { resignNote, resultLine } from "../game/results";
import { PieceIcon } from "../screen/art/Pieces";
import { useSettings } from "../app/settings";
import { Game, useMedia, type OnlineGame as OnlineGameProps } from "../screen/GameScreen";
import { playerColor, playerPiece } from "../screen/theme";
import "../screen/overlays.css";
import { Chat } from "./Chat";
import { ReactionLayer, ReactionPicker } from "./Reactions";
import { useTurnAlerts } from "./turn-alerts";
import { clockText, formatLeft, soonest, useNow } from "./clock";
import { seatConnection } from "./seats";
import type { OnlineGameStore } from "./game-store";
import type { OnlineSession, SessionView } from "./session";

function SeatBadge({
  room,
  playerId,
  offset,
  you,
}: {
  room: RoomStateInfo;
  playerId: string;
  offset: number;
  you: string | null;
}) {
  const seat = room.seats.find((s) => s.seatId === playerId);
  const clock = room.paused ? null : room.clocks.find((c) => c.actor === playerId);
  const ticking = seat?.connection === "held" || !!clock;
  const now = useNow(500, ticking);
  const connection = seatConnection(seat, now + offset);
  const left = soonest(room.clocks, playerId, offset, now);
  if (!connection && !left && playerId !== you) return null;
  return (
    <span className="player-online">
      {playerId === you && <span className="visually-hidden"> (you)</span>}
      {connection && (
        <span className={`conn-pill seat-conn${seat?.connection === "bot" ? " bot" : ""}`}>
          {connection}
        </span>
      )}
      {left && !room.paused && (
        <span
          className={`seat-clock num${left.ms < 10_000 ? " low" : ""}`}
          title={clockText(left.clock, left.ms)}
        >
          <span className="visually-hidden">{clockText(left.clock, left.ms)}</span>
          <span aria-hidden="true">{formatLeft(left.ms)}</span>
        </span>
      )}
    </span>
  );
}

function MyClock({ room, you, offset }: { room: RoomStateInfo; you: string; offset: number }) {
  const now = useNow(250);
  const left = soonest(room.clocks, you, offset, now);
  if (!left) return null;
  return (
    <p className={`my-clock num${left.ms < 10_000 ? " low" : ""}`} role="timer">
      {clockText(left.clock, left.ms)}
    </p>
  );
}

/** The game screen for an online room: the shared game screen plus chat, clocks and seats. */
export function OnlineGame({
  session,
  view,
  room,
  game,
  onLeave,
}: {
  session: OnlineSession;
  view: SessionView;
  room: RoomStateInfo;
  game: OnlineGameStore;
  onLeave: () => void;
}) {
  const snap = useSyncExternalStore(game.subscribe, game.getSnapshot);
  const you = game.player;
  const me = view.guestId;
  const [seenChat, setSeenChat] = useState(() => view.chat.at(-1)?.id ?? 0);
  const [leaving, setLeaving] = useState(false);
  const over = !!snap.committed.result;
  const live = view.status === "joined" || view.status === "reconnecting";
  const settings = useSettings();
  const still = useMedia("(prefers-reduced-motion: reduce)") || settings.motion === "reduced";
  const seats = room.seats;
  const seatOf = useCallback(
    (guestId: string) => seats.find((x) => x.guestId === guestId)?.seatId ?? null,
    [seats],
  );
  const nameOf = useCallback(
    (guestId: string) => seats.find((x) => x.guestId === guestId)?.name ?? "Someone",
    [seats],
  );
  const canReact = view.status === "joined" && !!you;
  useTurnAlerts(snap, you, room.code);

  // Browser Back asks first: leaving hands the seat to a bot.
  useEffect(() => {
    if (over || !you) return;
    setLeaveGuard({
      path: window.location.pathname,
      onBlocked: () => setLeaving(true),
    });
    return () => setLeaveGuard(null);
  }, [over, you]);

  const players = snap.committed.players;
  const colorOf = (guestId: string) => {
    const seat = room.seats.find((s) => s.guestId === guestId);
    return seat ? playerColor(players, seat.seatId) : undefined;
  };
  const unread = view.chat.filter((m) => m.id > seenChat && m.guestId !== me).length;
  const lastChat = view.chat.at(-1)?.id ?? 0;
  const mapName = snap.committed.config.map.name;
  const presetId = snap.committed.config.presetId;
  const preset = presetId ? (estates.getPreset(presetId)?.name ?? presetId) : "custom";

  const online: OnlineGameProps = {
    store: game,
    info: `Room ${room.code}, ${mapName} board, ${preset} rules${
      room.settings.tweaks !== "{}" ? " with changes" : ""
    }`,
    badge: (id) => <SeatBadge room={room} playerId={id} offset={view.clockOffset} you={you} />,
    clock: you ? <MyClock room={room} you={you} offset={view.clockOffset} /> : null,
    chat: (
      <Chat
        session={session}
        messages={view.chat}
        me={me}
        colorOf={colorOf}
        disabled={view.status !== "joined"}
        reactions={
          settings.reactions && you ? (
            <ReactionPicker onReact={(e) => session.react(e)} disabled={!canReact} />
          ) : null
        }
      />
    ),
    unread,
    onChatSeen: () => setSeenChat(lastChat),
    menu: (close) => (
      <OnlineMenu
        session={session}
        view={view}
        room={room}
        game={game}
        onClose={close}
        onLeave={() => {
          close();
          setLeaving(true);
        }}
      />
    ),
    results: <OnlineResults game={game} />,
    reactions:
      settings.reactions && you
        ? {
            bar: <ReactionPicker onReact={(e) => session.react(e)} disabled={!canReact} />,
            tray: <ReactionPicker onReact={(e) => session.react(e)} disabled={!canReact} compact />,
          }
        : null,
    banner: (
      <>
        {settings.reactions && (
          <ReactionLayer reactions={view.reactions} seatOf={seatOf} nameOf={nameOf} still={still} />
        )}
        {view.status === "reconnecting" && (
          <p className="conn-banner" role="status">
            Connection lost. Reconnecting… Your seat is kept for a minute, then a bot plays it until
            you're back.
          </p>
        )}
        {view.notice && (
          <p className="notice" role="alert" key={view.notice.id}>
            {view.notice.text}
          </p>
        )}
        {leaving && (
          <LeaveDialog
            onStay={() => setLeaving(false)}
            onLeave={() => {
              setLeaveGuard(null);
              onLeave();
            }}
          />
        )}
      </>
    ),
  };
  return live || over ? <Game online={online} /> : null;
}

function LeaveDialog({ onStay, onLeave }: { onStay: () => void; onLeave: () => void }) {
  return (
    <div className="handover" role="dialog" aria-modal="true" aria-labelledby="leave-title">
      <div className="handover-card">
        <h2 id="leave-title">Leave the game?</h2>
        <p>
          A bot plays your seat from now on. You can come back with the room link while the game
          lasts, and take over again.
        </p>
        <div className="menu-confirm">
          <button type="button" className="button primary" autoFocus onClick={onStay}>
            Keep playing
          </button>
          <button type="button" className="button danger" onClick={onLeave}>
            Leave game
          </button>
        </div>
      </div>
    </div>
  );
}

/** The online in-game menu: resign, the other players (mute, and kick for the host), leave. */
function OnlineMenu({
  session,
  view,
  room,
  game,
  onClose,
  onLeave,
}: {
  session: OnlineSession;
  view: SessionView;
  room: RoomStateInfo;
  game: OnlineGameStore;
  onClose: () => void;
  onLeave: () => void;
}) {
  const s = game.getSnapshot().committed;
  const you = game.player;
  const me = view.guestId;
  const isHost = !!me && room.hostId === me;
  const [resigning, setResigning] = useState(false);
  const [kicking, setKicking] = useState<string | null>(null);
  const mine = s.players.find((p) => p.id === you);
  const canResign = !s.result && mine?.status === "active";
  const others = room.seats.filter((seat) => !seat.isBot && seat.guestId && seat.guestId !== me);
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        className="sheet menu"
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="button primary" onClick={onClose}>
          Back to the game
        </button>
        {others.length > 0 && (
          <section>
            <h3>Players</h3>
            <ul className="menu-people">
              {others.map((seat) => {
                const muted = view.muted.includes(seat.guestId);
                return (
                  <li key={seat.seatId}>
                    <span className="menu-person">{seat.name}</span>
                    {kicking === seat.guestId ? (
                      <span className="menu-row">
                        <button
                          type="button"
                          className="button small danger"
                          onClick={() => {
                            session.kick(seat.guestId);
                            setKicking(null);
                          }}
                        >
                          Remove {seat.name}
                        </button>
                        <button
                          type="button"
                          className="button small"
                          onClick={() => setKicking(null)}
                        >
                          Cancel
                        </button>
                      </span>
                    ) : (
                      <span className="menu-row">
                        <button
                          type="button"
                          className="button small"
                          aria-pressed={muted}
                          onClick={() => session.setMuted(seat.guestId, !muted)}
                        >
                          {muted ? "Unmute" : "Mute"}
                          <span className="visually-hidden"> {seat.name}</span>
                        </button>
                        {isHost && seat.connection !== "bot" && (
                          <button
                            type="button"
                            className="button small"
                            onClick={() => setKicking(seat.guestId)}
                          >
                            Remove<span className="visually-hidden"> {seat.name}</span>
                          </button>
                        )}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
            {isHost && (
              <p className="menu-note">A removed player can't come back; a bot plays their seat.</p>
            )}
          </section>
        )}
        {canResign && mine && (
          <section>
            {resigning ? (
              <div className="menu-confirm">
                <p>{resignNote(mine.name)}</p>
                <button
                  type="button"
                  className="button danger"
                  onClick={() => {
                    game.act({ type: "resign" }, mine.id);
                    setResigning(false);
                    onClose();
                  }}
                >
                  Resign
                </button>
                <button type="button" className="button" onClick={() => setResigning(false)}>
                  Keep playing
                </button>
              </div>
            ) : (
              <button type="button" className="button" onClick={() => setResigning(true)}>
                Resign
              </button>
            )}
          </section>
        )}
        <section>
          <button type="button" className="button" onClick={onLeave}>
            Leave game
          </button>
        </section>
      </div>
    </div>
  );
}

/**
 * Game over online: the winner, the standings and, once the server has sent them, the same stats
 * as a local game (rent, jail, top earner; I-021). Before that, net worth only.
 */
function OnlineResults({ game }: { game: OnlineGameStore }) {
  const s = game.getSnapshot().committed;
  const stats = game.finalStats;
  const worth = (id: string) => estates.netWorth(s, id);
  const winners = new Set(s.result?.winners ?? []);
  const byView = [...s.players].sort(
    (a, b) =>
      Number(winners.has(b.id)) - Number(winners.has(a.id)) ||
      Number(b.status === "active") - Number(a.status === "active") ||
      worth(b.id) - worth(a.id),
  );
  const rows = stats
    ? stats.ranking.map((r) => ({ ...r, out: r.outRound !== null }))
    : byView.map((p) => ({
        id: p.id,
        name: p.name,
        netWorth: worth(p.id),
        out: p.status !== "active",
      }));
  const winner = rows[0];
  return (
    <div className="handover gameover" role="dialog" aria-modal="true" aria-labelledby="over-title">
      <div
        className="handover-card wide"
        style={{ "--who": playerColor(s.players, winner?.id) } as CSSProperties}
      >
        {winner && (
          <PieceIcon
            piece={playerPiece(s.players, winner.id)}
            color={playerColor(s.players, winner.id)}
            label=""
            decorative
          />
        )}
        <h2 id="over-title">
          {winner && winners.has(winner.id) ? `${winner.name} won` : "Game over"}
        </h2>
        <p>{resultLine(s)}</p>
        <table className="ranking">
          <thead>
            <tr>
              <th scope="col">Player</th>
              <th scope="col">Net worth</th>
              {stats && (
                <>
                  <th scope="col">Rent in</th>
                  <th scope="col">Rent out</th>
                  <th scope="col">Turns in jail</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const full = stats?.ranking.find((x) => x.id === r.id);
              return (
                <tr key={r.id}>
                  <th scope="row">
                    {i + 1}. {r.name}
                    {r.id === game.player && " (you)"}
                    {r.out && (
                      <span className="out">
                        {full?.outRound != null ? ` (out in round ${full.outRound})` : " (out)"}
                      </span>
                    )}
                  </th>
                  <td className="num">{money(s, r.netWorth)}</td>
                  {full && (
                    <>
                      <td className="num">{money(s, full.rentCollected)}</td>
                      <td className="num">{money(s, full.rentPaid)}</td>
                      <td className="num">{full.jailTurns}</td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
        {stats?.topEarner && (
          <p>
            Most rent: {tileName(s, stats.topEarner.tile)}, {money(s, stats.topEarner.rent)}.
          </p>
        )}
        <div className="menu-row">
          <button type="button" className="button primary big" onClick={() => navigate("/online")}>
            Play online again
          </button>
          <button type="button" className="button" onClick={() => navigate("/")}>
            Home
          </button>
        </div>
      </div>
    </div>
  );
}
