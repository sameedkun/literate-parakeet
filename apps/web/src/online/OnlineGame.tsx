import { estates } from "@game/engine";
import type { RoomStateInfo } from "@game/server/protocol";
import { useCallback, useEffect, useState, useSyncExternalStore, type CSSProperties } from "react";
import { navigate, setLeaveGuard } from "../app/router";
import { money, tileName } from "../game/format";
import { awardsFrom, ownedCounts } from "../game/insights";
import { resignNote, resultLine } from "../game/results";
import { Awards, WorthChart } from "../screen/ResultsExtras";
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
  const mine = snap.committed.players.find((p) => p.id === you);
  // Only a player still in a running game has something to lose by leaving: ask them first.
  const askBeforeLeaving = !over && mine?.status === "active";
  const quit = () => {
    setLeaveGuard(null);
    void session.quit();
    navigate("/online");
  };

  // Browser Back asks first: leaving hands the seat to a bot.
  useEffect(() => {
    if (!askBeforeLeaving) return;
    setLeaveGuard({
      path: window.location.pathname,
      onBlocked: () => setLeaving(true),
    });
    return () => setLeaveGuard(null);
  }, [askBeforeLeaving]);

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
    you,
    info: `Room ${room.code}, ${mapName} board, ${preset} rules${
      room.settings.tweaks !== "{}" ? " with changes" : ""
    }`,
    exit: {
      label: "Leave",
      onClick: () => (askBeforeLeaving ? setLeaving(true) : onLeave()),
    },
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
    menu: (close, openHelp) => (
      <OnlineMenu
        session={session}
        view={view}
        room={room}
        game={game}
        onClose={close}
        onHelp={openHelp}
        onLeave={() => {
          close();
          if (askBeforeLeaving) setLeaving(true);
          else onLeave();
        }}
      />
    ),
    results: <OnlineResults session={session} view={view} room={room} game={game} />,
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
            name={mine?.name ?? ""}
            onStay={() => setLeaving(false)}
            onLeave={() => {
              setLeaveGuard(null);
              onLeave();
            }}
            onQuit={askBeforeLeaving ? quit : null}
          />
        )}
      </>
    ),
  };
  return live || over ? <Game online={online} /> : null;
}

/**
 * Leaving a running game: "Leave game" hands the seat to a bot and the player can come back with
 * the link while the game lasts; "Quit" resigns for good.
 */
function LeaveDialog({
  name,
  onStay,
  onLeave,
  onQuit,
}: {
  name: string;
  onStay: () => void;
  onLeave: () => void;
  /** Null when there is nothing to resign (already out, or the game is over). */
  onQuit: (() => void) | null;
}) {
  const [quitting, setQuitting] = useState(false);
  return (
    <div className="handover" role="dialog" aria-modal="true" aria-labelledby="leave-title">
      <div className="handover-card leave-card">
        <h2 id="leave-title">{quitting ? "Quit the game?" : "Leave the game?"}</h2>
        {quitting ? (
          <>
            <p>{resignNote(name || "You")}</p>
            <div className="menu-confirm">
              <button type="button" className="button primary" autoFocus onClick={onStay}>
                Keep playing
              </button>
              <button type="button" className="button danger" onClick={onQuit ?? undefined}>
                Quit for good
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="leave-options">
              <button type="button" className="button primary" autoFocus onClick={onStay}>
                Keep playing
              </button>
              <div className="leave-option">
                <button type="button" className="button" onClick={onLeave}>
                  Leave game
                </button>
                <p>A bot plays your seat. Come back with the room link to take over again.</p>
              </div>
              {onQuit && (
                <div className="leave-option">
                  <button type="button" className="button danger" onClick={() => setQuitting(true)}>
                    Quit
                  </button>
                  <p>Resign: you're out, and your properties go back to the bank.</p>
                </div>
              )}
            </div>
          </>
        )}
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
  onHelp,
  onLeave,
}: {
  session: OnlineSession;
  view: SessionView;
  room: RoomStateInfo;
  game: OnlineGameStore;
  onClose: () => void;
  onHelp: () => void;
  onLeave: () => void;
}) {
  const s = game.getSnapshot().committed;
  const me = view.guestId;
  const isHost = !!me && room.hostId === me;
  const [ending, setEnding] = useState(false);
  const [kicking, setKicking] = useState<string | null>(null);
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
        <button type="button" className="button" onClick={onHelp}>
          Help and shortcuts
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
        {isHost && !s.result && (
          <section>
            <h3>Host</h3>
            {ending ? (
              <div className="menu-confirm">
                <p>End the game now for everyone? Everyone sees the standings; the richest wins.</p>
                <button
                  type="button"
                  className="button danger"
                  onClick={() => {
                    session.endForEveryone();
                    setEnding(false);
                    onClose();
                  }}
                >
                  End the game
                </button>
                <button type="button" className="button" onClick={() => setEnding(false)}>
                  Keep playing
                </button>
              </div>
            ) : (
              <button type="button" className="button" onClick={() => setEnding(true)}>
                End the game for everyone
              </button>
            )}
          </section>
        )}
        <section>
          <button type="button" className="button" onClick={onLeave}>
            {s.result ? "Leave the room" : "Leave or quit"}
          </button>
        </section>
      </div>
    </div>
  );
}

/** The chart's data from what this screen saw, plus the final state. */
function onlineChart(game: OnlineGameStore, s: estates.EstatesState) {
  const rows = [
    ...game.worthHistory,
    {
      round: s.round,
      worth: Object.fromEntries(s.players.map((p) => [p.id, estates.netWorth(s, p.id)])),
    },
  ];
  return {
    rounds: rows.map((r) => r.round),
    series: s.players.map((p) => ({
      id: p.id,
      name: p.name,
      points: rows.map((r) => r.worth[p.id] ?? 0),
    })),
    // The game started before this screen did, unless the first sample is round 1.
    partial: (rows[0]?.round ?? 1) > 1,
  };
}

/**
 * Game over online: the winner, the standings and, once the server has sent them, the same stats
 * as a local game (rent, jail, top earner; I-021). Before that, net worth only.
 */
function OnlineResults({
  session,
  view,
  room,
  game,
}: {
  session: OnlineSession;
  view: SessionView;
  room: RoomStateInfo;
  game: OnlineGameStore;
}) {
  const s = game.getSnapshot().committed;
  const isHost = !!view.guestId && room.hostId === view.guestId;
  const hostName = room.seats.find((x) => x.guestId === room.hostId)?.name;
  const connected = view.status === "joined";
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
  const chart = onlineChart(game, s);
  const awards = awardsFrom(
    s.players.map((p) => p.id),
    {
      owned: ownedCounts(s),
      ...(stats
        ? {
            rentIn: Object.fromEntries(stats.ranking.map((r) => [r.id, r.rentCollected])),
            rentPaid: Object.fromEntries(stats.ranking.map((r) => [r.id, r.rentPaid])),
            jailTurns: Object.fromEntries(stats.ranking.map((r) => [r.id, r.jailTurns])),
          }
        : {}),
    },
  );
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
        <p>{resultLine(s, room.endedBy)}</p>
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
        <WorthChart
          state={s}
          rounds={chart.rounds}
          series={chart.series}
          {...(chart.partial ? { note: "Covers the rounds you watched on this screen." } : {})}
        />
        <Awards state={s} awards={awards} />
        {isHost ? (
          <div className="menu-row">
            <button
              type="button"
              className="button primary big"
              disabled={!connected}
              onClick={() => session.rematch()}
            >
              Rematch
            </button>
            <button
              type="button"
              className="button"
              disabled={!connected}
              onClick={() => session.backToLobby()}
            >
              Back to the lobby
            </button>
          </div>
        ) : (
          <p className="results-waiting" role="status">
            {hostName
              ? `Waiting for ${hostName} to start a rematch or go back to the lobby.`
              : "Waiting for the host."}
          </p>
        )}
        {isHost && (
          <p className="menu-note">
            Rematch starts a new game with everyone still here. The lobby lets you change the board,
            rules and players first.
          </p>
        )}
        <div className="menu-row">
          <button type="button" className="button" onClick={() => navigate("/online")}>
            Leave the room
          </button>
          <button type="button" className="button" onClick={() => navigate("/")}>
            Home
          </button>
        </div>
      </div>
    </div>
  );
}
