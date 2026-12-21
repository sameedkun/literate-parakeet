import { schema, t, type SchemaType } from "@colyseus/schema";

/** Room metadata synced to every client by Colyseus. The game itself travels as messages. */
export const SeatState = schema(
  {
    seatId: t.string(),
    /** "" for an empty seat or a bot seat. */
    guestId: t.string(),
    name: t.string(),
    isBot: t.boolean(),
    ready: t.boolean(),
    /** online | held | bot (see protocol `Connection`); "" for an empty seat. */
    connection: t.string(),
    /** Epoch ms when a held seat is handed to a bot (or freed, in the lobby); 0 otherwise. */
    holdEndsAt: t.number(),
    /** The piece and colour this seat plays with (0..7, as on the setup screen); -1 for none. */
    token: t.number(),
  },
  "SeatState",
);
export type SeatState = SchemaType<typeof SeatState>;

export const ClockState = schema(
  {
    clock: t.string(),
    actor: t.string(),
    kind: t.string(),
    /** Epoch ms while running; 0 while paused. */
    endsAt: t.number(),
    /** Time left while paused; 0 while running. */
    remainingMs: t.number(),
  },
  "ClockState",
);
export type ClockState = SchemaType<typeof ClockState>;

export const SettingsState = schema(
  {
    presetId: t.string(),
    mapId: t.string(),
    /** JSON of the rule tweaks. */
    tweaks: t.string(),
    seatCount: t.number(),
    visibility: t.string(),
  },
  "SettingsState",
);
export type SettingsState = SchemaType<typeof SettingsState>;

export const RoomState = schema(
  {
    code: t.string(),
    phase: t.string(),
    hostId: t.string(),
    settings: SettingsState,
    seats: t.array(SeatState),
    clocks: t.array(ClockState),
    paused: t.boolean(),
    /** Counts the games started in this room, so clients can tell a rematch from a resync. */
    gameNo: t.number(),
    /** How the last game ended early, if it did: "host" (the host ended it) or "". */
    endedBy: t.string(),
  },
  "RoomState",
);
export type RoomState = SchemaType<typeof RoomState>;
