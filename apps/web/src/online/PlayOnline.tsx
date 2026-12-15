import { CODE_LENGTH, type RoomListing } from "@game/server/protocol";
import { estates } from "@game/engine";
import { useState, useSyncExternalStore } from "react";
import { navigate } from "../app/router";
import {
  cleanName,
  lastRoom,
  parseRoomCode,
  saveInviteKey,
  saveName,
  savedInviteKey,
  savedName,
} from "./identity";
import { useRoomList } from "./room-list";
import { adoptSession, createFailure, isInviteKeyFailure, OnlineSession } from "./session";
import "../screens/screens.css";
import "./online.css";

/** How long "Back to your room" is offered after leaving a room's page. */
const LAST_ROOM_MS = 2 * 60 * 60 * 1000;

function subscribeOnline(listener: () => void) {
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
}

export function useOnline(): boolean {
  return useSyncExternalStore(subscribeOnline, () => navigator.onLine);
}

const mapName = (id: string) => estates.BUILT_IN_MAPS[id]?.name ?? id;
const presetName = (id: string) => estates.getPreset(id)?.name ?? id;

/** Play online: your name, create a room, join one by code, or pick an open room. */
export function PlayOnline() {
  const online = useOnline();
  const list = useRoomList(online);
  const [name, setName] = useState(savedName);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [inviteKey, setInviteKey] = useState(savedInviteKey);
  const [keyProblem, setKeyProblem] = useState<string | null>(null);
  const [last] = useState(() => {
    const room = lastRoom();
    return room && Date.now() - room.at < LAST_ROOM_MS ? room : null;
  });
  const clean = cleanName(name);

  const needName = () => {
    if (clean) {
      saveName(clean);
      return false;
    }
    setProblem("Enter your name first. Other players see it.");
    document.getElementById("online-name")?.focus();
    return true;
  };

  const create = async () => {
    if (needName() || busy) return;
    setBusy(true);
    setProblem(null);
    setKeyProblem(null);
    const key = inviteKey.trim();
    try {
      const session = await OnlineSession.create(
        clean,
        { visibility: "private" },
        { inviteKey: key },
      );
      saveInviteKey(key);
      adoptSession(session);
      navigate(`/r/${session.getSnapshot().code}`);
    } catch (e) {
      setBusy(false);
      if (isInviteKeyFailure(e)) {
        setKeyProblem(createFailure(e, key !== ""));
        document.getElementById("invite-key")?.focus();
      } else {
        setProblem(createFailure(e, key !== ""));
      }
    }
  };

  const join = (target: string) => {
    if (needName()) return;
    navigate(`/r/${target}`);
  };

  const joinTyped = () => {
    const parsed = parseRoomCode(code);
    if (!parsed) {
      setProblem(`A room code has ${CODE_LENGTH} letters and numbers, like K7QM2D.`);
      return;
    }
    join(parsed);
  };

  return (
    <main className="setup online">
      <header className="setup-head">
        <button type="button" className="button" onClick={() => navigate("/")}>
          Back
        </button>
        <h1 className="setup-title">Play online</h1>
      </header>

      {!online && (
        <p className="online-offline" role="status">
          You're offline. Online games need a connection; games on this device still work.
        </p>
      )}

      {last && (
        <p className="online-last">
          You were in room <strong className="room-code">{last.code}</strong>.
          <button type="button" className="button" onClick={() => join(last.code)}>
            Back to the room
          </button>
        </p>
      )}

      <section className="setup-section" aria-labelledby="name-h">
        <h2 id="name-h">
          <label htmlFor="online-name">Your name</label>
        </h2>
        <input
          id="online-name"
          className="name-input online-name"
          value={name}
          maxLength={20}
          autoComplete="nickname"
          placeholder="What friends call you"
          onChange={(e) => {
            setName(e.target.value);
            setProblem(null);
          }}
        />
      </section>

      <section className="setup-section online-start" aria-labelledby="start-h">
        <h2 id="start-h">Start a room</h2>
        <p className="setup-note">
          You pick the board and rules, then send friends the link or the code.
        </p>
        <div className="invite-key">
          <label htmlFor="invite-key">Invite key</label>
          <input
            id="invite-key"
            className="name-input invite-key-input"
            value={inviteKey}
            autoComplete="off"
            spellCheck={false}
            placeholder="Only if this server asks for one"
            aria-invalid={keyProblem ? true : undefined}
            aria-describedby={keyProblem ? "invite-key-problem" : undefined}
            onChange={(e) => {
              setInviteKey(e.target.value);
              setKeyProblem(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && online) void create();
            }}
          />
          {keyProblem && (
            <p id="invite-key-problem" className="setup-problems" role="alert">
              {keyProblem}
            </p>
          )}
        </div>
        <button
          type="button"
          className="button primary big"
          onClick={() => void create()}
          disabled={busy || !online}
        >
          {busy ? "Creating…" : "Create a room"}
        </button>
      </section>

      <section className="setup-section" aria-labelledby="join-h">
        <h2 id="join-h">Join a friend's room</h2>
        <form
          className="online-join"
          onSubmit={(e) => {
            e.preventDefault();
            joinTyped();
          }}
        >
          <input
            className="name-input room-code-input"
            aria-label="Room code or link"
            placeholder="Room code"
            value={code}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => {
              setCode(e.target.value);
              setProblem(null);
            }}
          />
          <button type="submit" className="button" disabled={!code.trim() || !online}>
            Join
          </button>
        </form>
      </section>

      {problem && (
        <p className="setup-problems online-problem" role="alert">
          {problem}
        </p>
      )}

      <section className="setup-section" aria-labelledby="open-h">
        <h2 id="open-h">Open rooms</h2>
        <RoomList list={list} online={online} onJoin={join} />
      </section>
    </main>
  );
}

function RoomList({
  list,
  online,
  onJoin,
}: {
  list: ReturnType<typeof useRoomList>;
  online: boolean;
  onJoin: (code: string) => void;
}) {
  if (!online) return <p className="setup-note">Connect to see the open rooms.</p>;
  if (list.status === "loading") return <p className="setup-note">Looking for open rooms…</p>;
  if (list.status === "error") {
    return (
      <p className="setup-note">
        Can't reach the game server right now, so open rooms can't be listed.
      </p>
    );
  }
  if (list.rooms.length === 0) {
    return (
      <p className="setup-note">
        No open rooms right now. Create one and set it to "Anyone can join" to list it here.
      </p>
    );
  }
  return (
    <ul className="room-list" aria-label="Open rooms">
      {list.rooms.map((r: RoomListing) => (
        <li key={r.code} className="room-row">
          <span className="room-row-host">{r.hostName ? `${r.hostName}'s room` : "Room"}</span>
          <span className="room-row-meta">
            {mapName(r.mapId)} board, {presetName(r.presetId)} rules
          </span>
          <span className="room-row-seats num">
            {r.seatsTaken} of {r.seatCount} seats
          </span>
          <button type="button" className="button" onClick={() => onJoin(r.code)}>
            Join<span className="visually-hidden"> {r.hostName}'s room</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
