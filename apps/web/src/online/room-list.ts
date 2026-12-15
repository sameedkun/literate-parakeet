/**
 * The public room list: Colyseus's lobby room streams the open public rooms (proposal 0004 §2),
 * so the list stays current without polling.
 */
import { Client, type Room } from "@colyseus/sdk";
import { LOBBY_ROOM, ESTATES_ROOM, type RoomListing } from "@game/server/protocol";
import { useEffect, useState } from "react";
import { serverUrl } from "./server-url";

interface Listed {
  roomId: string;
  metadata?: RoomListing;
}

export type RoomList =
  { status: "loading" } | { status: "error" } | { status: "ok"; rooms: RoomListing[] };

function listings(rooms: Listed[]): RoomListing[] {
  return rooms
    .map((r) => r.metadata)
    .filter((m): m is RoomListing => !!m && m.phase === "lobby" && m.seatsTaken < m.seatCount);
}

export function useRoomList(enabled: boolean): RoomList {
  const [list, setList] = useState<RoomList>({ status: "loading" });
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    let lobby: Room | null = null;
    let rooms: Listed[] = [];
    const show = () => live && setList({ status: "ok", rooms: listings(rooms) });
    new Client(serverUrl())
      .joinOrCreate(LOBBY_ROOM, { filter: { name: ESTATES_ROOM } })
      .then((room) => {
        if (!live) {
          void room.leave();
          return;
        }
        lobby = room;
        room.onMessage("rooms", (all: Listed[]) => {
          rooms = all;
          show();
        });
        room.onMessage("+", ([id, added]: [string, Listed]) => {
          rooms = rooms.filter((r) => r.roomId !== id).concat(added);
          show();
        });
        room.onMessage("-", (id: string) => {
          rooms = rooms.filter((r) => r.roomId !== id);
          show();
        });
        room.onLeave(() => live && setList({ status: "error" }));
        // The first list can arrive before these handlers exist: ask for it again.
        room.send("filter", { name: ESTATES_ROOM });
      })
      .catch(() => live && setList({ status: "error" }));
    return () => {
      live = false;
      void lobby?.leave();
    };
  }, [enabled]);
  return list;
}
