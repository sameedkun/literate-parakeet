import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { navigate } from "../app/router";
import "../screens/screens.css";
import { cleanName, parseRoomCode, saveName, savedName } from "./identity";
import { OnlineGame } from "./OnlineGame";
import { RoomLobby } from "./RoomLobby";
import { releaseSession, retainSession, sessionFor, type OnlineSession } from "./session";
import "./online.css";

/** `/r/K7QM2D`: a room by its link. Asks for a name first if this browser has none yet. */
export function RoomScreen({ code: raw }: { code: string }) {
  const code = parseRoomCode(raw);
  const [name, setName] = useState(savedName);
  if (!code) {
    return (
      <Notice title="That link doesn't look right">
        <p>Room codes have six letters and numbers, like K7QM2D. Check the link you were sent.</p>
      </Notice>
    );
  }
  const clean = cleanName(name);
  if (!clean) return <NamePrompt code={code} onDone={setName} />;
  return <Room code={code} name={clean} />;
}

function NamePrompt({ code, onDone }: { code: string; onDone: (name: string) => void }) {
  const [value, setValue] = useState("");
  const clean = cleanName(value);
  return (
    <main className="room-notice">
      <form
        className="home-card notice-card"
        onSubmit={(e) => {
          e.preventDefault();
          if (!clean) return;
          saveName(clean);
          onDone(clean);
        }}
      >
        <h1 className="setup-title">
          Join room <span className="room-code">{code}</span>
        </h1>
        <label className="notice-field">
          Your name
          <input
            className="name-input"
            value={value}
            maxLength={20}
            autoFocus
            autoComplete="nickname"
            placeholder="What friends call you"
            onChange={(e) => setValue(e.target.value)}
          />
        </label>
        <button type="submit" className="button primary big" disabled={!clean}>
          Join
        </button>
      </form>
    </main>
  );
}

function Notice({
  title,
  children,
  actions,
}: {
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <main className="room-notice">
      <div className="home-card notice-card" role="status">
        <h1 className="setup-title">{title}</h1>
        {children}
        <div className="home-actions">
          {actions}
          <button type="button" className="button" onClick={() => navigate("/online")}>
            Play online
          </button>
        </div>
      </div>
    </main>
  );
}

function useSession(code: string, name: string): OnlineSession {
  const [session] = useState(() => sessionFor(code, name));
  useEffect(() => {
    retainSession(session);
    return () => releaseSession(session);
  }, [session]);
  return session;
}

function Room({ code, name }: { code: string; name: string }) {
  const session = useSession(code, name);
  const view = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const leave = () => {
    void session.leave();
    navigate("/online");
  };

  const room = view.room;
  const game = view.game;
  const finishedGame = !!game?.getSnapshot().committed.result;

  if (view.status === "failed") {
    return (
      <Notice title="Can't join this room">
        <p>{view.failure}</p>
      </Notice>
    );
  }
  if (view.status === "kicked") {
    return (
      <Notice title="You were removed from this room">
        <p>The host removed you, so you can't rejoin this room.</p>
      </Notice>
    );
  }
  if (view.status === "replaced") {
    return (
      <Notice
        title="This room is open somewhere else"
        actions={
          <button type="button" className="button primary" onClick={() => session.retry()}>
            Play here instead
          </button>
        }
      >
        <p>You opened this room in another tab or on another device, so this one stopped.</p>
      </Notice>
    );
  }
  if (view.status === "lost") {
    return (
      <Notice
        title="Connection lost"
        actions={
          <button type="button" className="button primary" onClick={() => session.retry()}>
            Try again
          </button>
        }
      >
        <p>{view.failure}</p>
        {room?.phase === "playing" && (
          <p>A bot plays your seat meanwhile. Come back with the link to take over again.</p>
        )}
      </Notice>
    );
  }
  if (view.status === "closed" && !finishedGame) {
    return (
      <Notice title="This room has closed">
        <p>Everyone left, or the game ended a while ago.</p>
      </Notice>
    );
  }
  if (!room) {
    return (
      <main className="room-notice">
        <p className="home-card notice-card" role="status">
          {view.status === "reconnecting" ? "Reconnecting…" : `Joining room ${code}…`}
        </p>
      </main>
    );
  }
  if (room.phase === "lobby" || !game) {
    return (
      <>
        <RoomLobby session={session} view={view} room={room} onLeave={leave} />
        {view.status === "reconnecting" && (
          <p className="conn-banner" role="status">
            Connection lost. Reconnecting…
          </p>
        )}
        {view.notice && (
          <p className="notice" role="alert" key={view.notice.id}>
            {view.notice.text}
          </p>
        )}
      </>
    );
  }
  // A rematch is a new game with its own store: a fresh game screen.
  return (
    <OnlineGame
      key={`${game.gameNo}-${game.player ?? ""}`}
      session={session}
      view={view}
      room={room}
      game={game}
      onLeave={leave}
    />
  );
}
