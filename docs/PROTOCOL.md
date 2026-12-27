# Client ↔ server protocol

JSON text frames over one WebSocket per device (`/ws/room/:code`). Gameplay and
diagnostic metadata use a discriminated union on `type`, defined once with Zod in
`src/shared/protocol/` and imported by both client and worker. A fixed pair of
transport-only debug ping/pong strings is described below. Binary encoding
(e.g. MessagePack) is a later
optimization only if profiling says so - messages are small and infrequent.

## Implemented playable protocol

`src/shared/protocol/index.ts` is the current executable contract. It supersedes
the older illustrative launch sketches below wherever they differ. The scaffold
debug socket has been removed; `/api/health` remains.

- `GET /api/health` returns `{status: "ok"}` with `Cache-Control: no-store`.
  Adding `?debug=1` includes `diagnostics` (the type in
  `shared/protocol/worker-diagnostics.ts`): configured Worker name, request
  hostname, runtime (`cloudflare`, `local` or `unknown`) and nullable Cloudflare
  entry-point metadata (`colo`, nullable location and region). No room state,
  visitor geography or IP address is returned. Unknown POP codes remain visible
  without a location mapping. This endpoint does not locate the room's DO.

- `POST /api/rooms {name, config?, bots?}` returns 201 and `{roomCode, seat, token}`.
  `bots` (0–7, default 0) seats server bots after the creator. The app leaves it out:
  Play opens a room with its creator alone.
  A `name` keeps every script and emoji, up to 24 characters. Control and text
  direction characters are taken out, and a name with nothing to see is
  `invalid-room` (400). The same rule covers joining and local players.
  `timeLimitMinutes` goes up to 1,440 (one day): a longer one is stored as one day.
  A room saved with a longer match keeps it while its other settings change.
  `{screen: true, config?}` opens a room from a television instead: every place is
  empty, the answer is `{roomCode, seat: null, token, screen: true}`, and the first
  person who joins leads the room. Without a `config` its choices last 60 seconds
  instead of 30 (`TELEVISION_DECISION_SECONDS`), and `/tv` starts with the same value.
  No limit is shared by all players. One internet connection (an IPv4 address or an
  IPv6 /64) creates 100 rooms at once, then one more a minute, and at most 120 attempts
  a minute reach the server. A fixed edge key (1,200/minute per Cloudflare location)
  sheds floods. Cookies and other request headers change nothing. Denials return
  `{error: "rate-limited"}` with HTTP 429, `Retry-After` in seconds and
  `Cache-Control: no-store`; edge denials use 60 seconds, the others the time until
  one more room. Gate failures use the HTTP 503 error path below.
- `POST /api/rooms/:code/join {name}` returns 200 and another capability. An open
  lobby seats the newcomer in the first empty place, otherwise in the first bot's
  place. A locked room, a match in progress (or finished) puts them in the waiting
  list instead and returns `seat: null`. A lock stops nobody while no person sits in the
  room: the first one leads it, or nobody could ever let anyone in. `room-full` (409) means people already hold
  every place of a lobby, or eight people already wait. During a match people can
  wait even when every place is held: any player can go away and leave one.
  When eight people wait, a newcomer takes the place in line of the one who asked
  first and did not connect once within ten seconds.
  Creation limits do not apply to joining, reconnecting or moves.
- `POST /api/rooms/:code/screen {token?}` shows the room on one more
  television: 200 and `{roomCode, seat: null, token, screen: true}`. `token` is the
  capability a television kept from the last time: while the room still knows it, the
  same one comes back and no screen is added. In a locked room with a leader the new
  screen waits at the door (`asks` below). It is refused with 409 by a room that has
  four (`too-many-screens`) unless one of them is turned off: that one makes way, but
  one the leader let in never does so for a screen that waits at the door.
- `POST /api/rooms/:code/link {key, waiting?}` adds the device that scanned a player's
  code to that player's place: 200 and `{roomCode, seat, token, linked: true}`, with a
  capability of its own. The code has served once that device has connected. Until then
  the same code can be sent again, which replaces the capability: an answer can get lost.
  A code that has served, is over ten minutes old, was replaced
  by a newer one or is malformed answers 409 `link-expired`. `waiting` is the capability
  of a place in line this phone already has in the room, given up in exchange; anything
  else there is ignored. A place has four devices
  at most (409 `too-many-devices`); one that is asleep makes way for a new one. It
  works in a locked room and during a match. See `link-device` below.
- `GET /api/rooms/:code` returns 200 and `{status, locked}`, or `room-not-found`
  (404). Who is in the room is only told to its people, in `lobby`.
- Joining, looking up, showing a room and adding a device share two edge limits with
  keys of our own: the room code (120/minute) and one fixed key per Cloudflare
  location (6,000/minute).
  Above them the answer is 429 `rate-limited` with `Retry-After: 60` and `no-store`.
  When the limiter itself fails, the request goes on. Connections and departures of
  people already in a room are not counted.
- `POST /api/rooms/:code/leave`, authenticated with `Authorization: Bearer <token>`,
  returns 200 and `{ok:true,seatKept}` after departure. `seatKept` is true when the
  capability still opens a seat of a running match, so the client may offer it again.
  In a lobby it releases the device's seat and local players, revokes its capability and closes all its sockets with
  1008 (`Left room`). The leader passes to the first remaining online person with
  their own device, or the first remaining device if all are offline. Approved,
  connected waiting members take released places. With no devices left the room
  unlocks and admits waiting members; the next person seated becomes leader.
  Waiting members can leave and revoke their membership during any room phase.
  During a match, seated devices retain their places and capability, close all
  their sockets and receive the usual grace for every local player too. While another of
  the player's devices is connected, only the device that asks goes, in every phase:
  the place stays theirs. During a match its capability still opens that place
  (`seatKept: true`). In a lobby or after a match it is revoked, with the codes the
  place had shown; if it is the one they came with, the first connected one
  takes over its local players, and gets a fresh `welcome` without `linked`. Their
  devices and tabs that sleep while they leave a lobby hear `Left room` when they come back. A
  screen that leaves is forgotten. Temporary
  socket disconnection keeps lobby seats and leadership for reconnect. The client
  clears credentials only after confirmation (or 401 when already unavailable). An
  unknown room and an unknown capability get the same 401 `unauthorized`, here and
  on the WebSocket.
- `/api/health`, `/api/rooms/:code/health` and `/api/queues/:mode/health` report
  service liveness directly from the Worker, without a Durable Object lookup.
  Room health validates the code format but does not establish that a room exists.
- The WebSocket uses `Sec-WebSocket-Protocol: polytour, seat.<token>`, selects
  `polytour` in the response, and checks the same Origin before entering the room.
  Capability tokens never appear in public state, lobby, events, or URLs.
- First send `sync {lastSeq:null}` for a snapshot, or a known sequence for replay.
  `welcome {protocolVersion,you,seq,snapshot,lobby,randomness}` always comes first.
  `you` is `{seat, member}`: a seat for a seated device, or `seat: null` and a
  waiting member id. A television has neither, and `screen` with its own id; a device
  added to a place has that `seat` and `linked: true`. Both are omitted otherwise. A
  waiting member or a screen receives the lobby and every event (they
  watch the match) but cannot act. When a member gets a place, the same socket gets a
  fresh `welcome` with its new seat; when the leader returns to the lobby, every
  socket gets a `welcome` with `seq: 0` and no snapshot.
  Replay then sends the contiguous events and any persisted dice proof receipts. One
  device gets a replay at most every five seconds; in between, the `welcome` carries
  a snapshot instead. The others receive `lobby` and `presence` on the first `sync`
  of a socket, or when it gave somebody a place, not each time it asks again.
- New servers optionally advertise `roomDebugVersion: 1` in `welcome`. Only then,
  while Debug is open, the client requests `debug-info` once on open/reconnect.
  The socket-specific `room-diagnostics {value}` response is validated by
  `shared/protocol/room-diagnostics.ts`. It contains the requesting socket's saved
  Worker ingress metadata, connected seats' ingress POPs (an empty list for someone
  without a seat), the `GameRoom` class,
  local SQLite storage and an optional enforced jurisdiction. Exact physical DO
  location is always null: it is not exposed by the runtime. No IP, capability,
  DO identifier or database contents are exposed. Diagnostics are neither game
  events nor broadcasts and do not change the event sequence or game state.
- The fixed strings `polytour-debug-ping-v1` / `polytour-debug-pong-v1` measure
  room WebSocket round-trip time every five seconds while Debug is open, visible
  and online. `setWebSocketAutoResponse` answers without running game JavaScript,
  SQL or alarms. The client handles the exact pong before JSON parsing. Its
  bounded per-socket FIFO retains expired/suspended attempts so a late fixed pong
  cannot be attributed to a new measurement. Socket replacement resets that FIFO.
  Old servers without the capability are never sent these new debug messages.
- `ping {t}` returns `pong {t, serverNow}`, with `t` unchanged. The client sends five in
  a row after `welcome`, only while it plays music: the music is at the same place for
  everybody (see ANIMATION.md, Sound). It asks again at most every five minutes, and only
  just after a message of the room. `serverNow` is taken as the middle of the round trip.
- The room leader is `lobby.hostSeat`: the creator, until they hand the role on.
  During a match, and on its results, a leader who is gone (see `absent` below)
  loses the role to the first person clockwise who is there with their own device.
  With nobody there it passes when somebody comes back. A former leader returns as
  an ordinary player, and a waiting member never leads.
  Leader operations are `start {fillBots}`, `settings {config}`, `add-bot {seat}`,
  `remove-bot {seat}`, `remove-player {seat}` (these five in the lobby only),
  `transfer-host {seat}`,
  `lock {locked, streamer?}`, `admit {member}`, `deny {member}`, `remove-screen {screen}`,
  `replace-bot {member, seat}`,
  `replace-bot-local {seat, name}`, `decline-claim {member}` (these three during a match) and `return-to-lobby` (during or after a match). Anyone else
  gets `host-only`; a waiting member gets `not-seated` for any operation except
  `claim-seat`, and a screen for every one.
  A room has eight places (four when it was opened before rules version 15) and
  starts with two to eight players. `lobby.seats` has one entry per place. `add-bot` seats a
  server bot on any empty place (`seat-taken` if someone has it, `unknown-seat` if a
  four-place room does not have it) and `remove-bot` frees a bot's place (`not-a-bot`
  otherwise). Each bot that sits down, `start {fillBots: true}` included, draws a random
  name nobody at the table has. Nobody else changes place in the lobby. `start {fillBots: true}` completes a
  smaller table to four players with bots; `start {fillBots: false}` starts with the occupied places and is
  rejected with `players-required` below two. A match needs its four corners (seats 0
  to 3) first: at the start, players from seats 4 to 7 take the empty ones in seat order,
  with their figurine, and their devices get a new `welcome`. Everybody then gets `lobby`
  with the final seats, bots included, just before the match events: the first image of
  the match already has everyone's name, corner and figurine. Everyone else keeps their
  lobby seat number (colour and corner), so a smaller match can have gaps such as seats 0,
  1 and 3. Settings are validated and freeze when the match starts.
- `transfer-host` needs another person with their own device (`not-transferable`
  for the leader's seat, a bot, an empty place, a local player or, once the match
  started and until everyone is back in the lobby, a player who is gone or not
  connected). `lock` holds
  newcomers as `approved: false` members; unlocking admits them all. With
  `streamer: true` or `false` in a `lock {locked: true}`, the leader says whether their
  screen is filmed. While it is, `lobby.streamer: true` (omitted otherwise) asks every
  device of the room to hide the code. A `lock {locked: true}` without it changes nothing
  there, unlocking ends it, and it outlives a disconnection or a new leader, who can end
  it. `admit` seats
  an admitted member at once in a lobby (in an empty place, else instead of a bot,
  while they are connected); `deny` removes a member and closes their sockets with code 4003
  (`Not admitted`), so their capability stops working. A later connection with it is
  accepted, then closed the same way on its first message, so someone who was offline
  hears it too. `replace-bot` hands the
  place of a bot, or of a player who is gone, to an admitted member: the engine emits `PlayerControlChanged {seat,
  control: "human", name}` and the seat keeps its money, cities, cards and turn.
  If that seat was deciding, `DecisionOpened` gives the newcomer the whole decision
  window. It is refused while dice or a pause vote are pending; an accepted pause
  allows it. `replace-bot-local` does the same for someone sharing the leader's
  screen, who becomes a local player.
- `remove-player {seat}` takes a person with their own device out of the lobby
  (`not-removable` for the leader's seat, a bot, an empty place or a local player).
  In one step it frees the seat and its local players, revokes the capability and
  locks the room, so that person can only come back if the leader lets them in. Their
  sockets close with code 4003 (`Removed`), as does a later connection with that
  capability, on its first message, and an admitted person who waits takes the place.
  The room remembers the last 32 people, screens and devices it sent away; older
  capabilities get the plain 401.
- A **screen** shows the room and never plays, votes or leads. `lobby.screens` lists
  them as `{id, online, asks?}` (omitted when there is none). `asks: true` is a screen at
  the door of a locked room: it shows that it waits, it does not count for `lobby.tv`, and
  the leader lets it in with `admit {member: <screen id>}` or unlocks the room. It hears
  the same messages as a person who waits, all of them public. A screen can send
  one operation, `lock {locked: true}` without `streamer`: with Streamer on, a television closes the door of a
  room nobody leads yet. It cannot open it (`not-seated`). The leader's
  `remove-screen {screen}` closes one with code 4003 (`Removed`), in every phase
  (`screen-not-found` when it is gone). It does not lock the room, so whoever holds
  the code can ask to show the room again, or show it while the room is open. A room with only
  screens connected sleeps like an empty one, and its lobby expires two hours after it
  opened, like any other.
- **Several devices** can play one place, at any time and with the same rights; the
  first answer the room receives counts. `link-device {seat}` asks for a code: the
  sender's socket, and no other, gets `link {id, seat, key, expiresAt}` before its
  `ack`. The room keeps a hash of the last key of each place, for ten minutes, and
  the first device that posts it to `/link` uses it up. For the sender's own seat the
  device is added. For a local player it moves them instead: the seat gets the new
  device's capability, its `controller` becomes null, requests for it end, and in a
  match it has the usual 60 seconds to connect. Anybody else's seat is
  `not-your-seat`.
  `unlink-devices` disconnects the devices added to the sender's own seat, with every
  code they could still show: they close with 4003 (`Unlinked`). An added device can
  send it too and stays, with the device the player came with.
  `lobby.seats[n].devices` counts the connected ones, and is omitted at one or none.
  The client puts the key after the hash of the address it draws as a QR code
  (`/?room=CODE#link=KEY`), which a browser never sends: it reaches no log and no
  referrer.
- `display {tv}` tells the room that this seated device now shows the table for the
  people around it, or no longer does. It is never answered: the next `lobby` shows
  it, and it costs five messages of the socket's rate. A new socket starts without it,
  so the client says it again after a reconnection. `lobby.tv: true` means that some
  connected screen or device shows the table. `lobby.seats[n].tvOnly: true` means that
  the player has no other device to answer with, so the television takes their answers:
  every other one is disconnected, or let the player's last decision run out and has
  given no sign of life since. A phone with a dead battery can look connected for a
  long time. A connection counts from its first `sync`: a page that reloads can leave
  one behind that never sends any. Both lobby fields are omitted when false.
- An operation that asks for what the room already has (`settings`, `lock`,
  `choose-pawn`, `bot-difficulty`, `admit`, `claim-seat`, `decline-claim`) gets its
  `ack` and changes nothing: no write, no `lobby` for the others.
- Operations that change the room are counted. A device can make 40 at once and gets
  one back every three seconds; the room as a whole 90, and one back every second.
  The leader counts towards the room but is only held up by their own 40. Beyond that
  the answer is `rate-limited`: nothing changes and the socket stays open. The room
  stores the count, so reconnecting does not reset it. Game actions are not counted,
  except `RequestPause` from someone who plays alone: 20 in a row, then one every ten
  seconds (`ResumeGame` always works).
- `claim-seat {seat | null}` belongs to admitted waiting members during a match:
  they ask for the place of a live bot or of a player who is gone, change their mind
  or withdraw (`already-seated`, `not-admitted`, `game-not-started`, `game-over`,
  `not-a-bot`, `player-present`). The request shows
  as `lobby.waiting[n].wants`, survives a reload and grants nothing by itself: the
  leader answers with `replace-bot` or `decline-claim`. Filling a place clears every
  request for it, and so does the return of the player it belongs to.
- `lobby.seats[n].absent: true` marks a player of an active match who is gone; the
  field is omitted otherwise. Only the room decides it, for all the devices of a
  person: every socket stayed closed through the 60-second grace, or they are connected but
  let its last two decisions or more run out without a sign of life, over at least 60
  seconds from the opening of the first, or from a later sign of life, to the end of
  the last. With short decisions that takes more than two. A decision that ran out
  before the device connected or gave its last sign of life does not count.
  `lobby.seats[n].missed` (on a device's own seat, omitted at zero) counts
  those decisions, and the client asks its player from the first one, as long as the
  match is active and somebody on that screen is not bankrupt. Any message a
  person causes is a sign of life, even a refused one; `sync`, `ping`, `debug-info`
  and `consider {tile: null}` are not. `here`, with no other field and no answer, is
  the sign for a click or key that sends nothing else. A sign of life or a
  reconnection clears the count, the mark and the requests for those places. An
  agreed pause clears every count.
- `replace-bot` and `replace-bot-local` check this again at the moment of the change
  and answer `player-present` when the player is there: a present player never loses
  their place. Other people sharing the screen of a replaced device become server
  bots in the same change (`PlayerControlChanged {control: "bot"}`); replacing a
  local player alone changes only that seat. The former capability stops working:
  open sockets close with code 4004 and the newcomer's name as the reason, and a
  later connection is accepted, then closed the same way on its first message. (A
  close sent along with the upgrade can be lost.) That person can join again with
  the code like anybody else.
- `choose-pawn {seat, pawn}` (lobby only) picks a cosmetic figurine for the sender's
  own seat or local players, or for a bot when the leader sends it (`not-your-seat`
  otherwise). Bots give theirs up; another person's is refused with `pawn-taken`. A bot
  takes the figurine of another bot by swapping, and no other bot changes. `lobby.seats[n].pawn` is the resolved figurine,
  unique at the table, and freezes when the match starts.
- `consider {tile | null, seat?}` tells the others which space the deciding player
  looks at before confirming. The room relays it as `considering {seat, tile}` to the
  other synced sockets only when that seat owes the pending decision, the sender
  controls it and the tile is among its `legalActions`. Anything else is dropped
  silently. It is never stored, acknowledged, replayed or part of the event
  sequence; clients clear it on the next `events` or `welcome`, and on a `presence`
  of that seat. During a `sell` decision they keep it through a batch made only of
  `PauseChanged`, `GameResumed` and `PlayerControlChanged` for other seats, because
  the seller keeps their choice too and does not send it again.
- **A television and phones in step.** A phone without a board follows what the
  television shows, however slowly that one draws. Newer rooms say so with
  `stepVersion: 1` in `welcome`: without it a client sends none of these messages, and
  a room sends them only to a device that said `step`. Neither side ever gets a message
  it does not know, so the protocol version stays the same.
  - `step {as: "tv" | "controller" | null}` says what the device does for the others:
    a television somebody looks at (`null` while its page is hidden), or a phone in front
    of one. Only a screen that was let in, or a device that said `display {tv: true}`,
    can be a television. `lobby.inStep: true`, omitted otherwise, means that at least
    one of each is connected. Everything below is dropped without it.
  - `shown {seq}`, from a television only, tells that this event is on screen: the dice
    lie still, the wheel has stopped, the card is there. It is about one message for
    each roll and each card. With several televisions, the first one tells. A device that
    says `step` hears the last one again, so a phone back from its board does not wait
    for what was told in the meantime.
  - `skip {seq}`, from a player's phone or a television, ends the event with this number
    everywhere: what is read, so a card, a note or an announcement. A person who waits
    for a place cannot send it. It is dropped before a television has shown the event,
    and still counts when that television has left since.
  - The room passes both on as sent to the other devices in step, and to nobody else.
    `seq` is the number of an event in the match, so late news never touches the event
    after it; each connection tells a number once and only goes up. Neither is stored,
    acknowledged, replayed or part of the event sequence. `skip` is a sign of life,
    `shown` and `step` are not. All count in the usual limit of a socket. After a `skip`
    the room may only let a bot answer sooner (ARCHITECTURE.md, Timers).
  - `music {startsAt, late}`, from a television only, tells how many milliseconds its
    music is behind everybody else's, or before it when negative: whole numbers, 15 s at
    most either way. `startsAt` is when the piece started on the shared timeline, and
    names it. A piece nothing was said about is on time, and so is the next one. The room
    passes it on to phones only, never to another television or a computer, in the lobby
    as in a match. When several televisions tell of the same piece, the first one counts
    until that piece ends or it is gone; one that reconnects is still the same one. The
    room keeps the last word, only one, in the attachment of the socket that told it, and
    a phone that says `step` later hears it.
    Like `shown` it is not stored, acknowledged or replayed, is no sign of life and sets
    no alarm. It is about one message for each piece, and none without a phone.
- `return-to-lobby` discards the match
  (state, event log, commands, timers, requests) and keeps places, bots, settings and
  the frozen rules version; admitted members then take empty places, then bots'.
- Local players share a device: `add-local {seat, name}` (lobby only, any seated
  device, any empty place) and `remove-local {seat}` (its device or the leader;
  `not-local` for any other seat). `lobby.seats[n].controller` names the device's
  seat. Intents carry an optional `seat` for a local player; a device may only name
  its own seat or its local players (`not-your-seat`). Local players connect,
  disconnect and get their 60-second grace together with their device.
- Protocol version 15 adds screens and several devices for one player: rooms opened with
  `{screen: true}`, `/screen` and `/link`, `you.screen` and `you.linked`,
  `lobby.screens`, `lobby.tv`, `seats[n].devices` and `tvOnly`, `link-device`,
  `unlink-devices`, `remove-screen`, `display` and `link`. No game action, event or rule
  changes. Older clients reload.
- Protocol version 14 adds an optional `untilLap` on `ShieldRaised` and
  `shieldUntilLap` on a property: the owner's lap count that ends a Shield from rules
  version 17. That Shield sends no `ShieldBroken`, because its property is never a legal
  target. A helpful card without a target is followed by a `MoneyTransferred` from the
  bank with the reason `Unusable card`. Older clients reload.
- Protocol version 13 adds two public events that change no state and come right before
  what they announce: `CardAimed {seat, card, tile}` when a card has its target, and
  `SaleConfirmed {seat, creditor, tiles, amount}` when a seller confirms. `Roll` takes an
  optional `power`, an integer from 1 to 100, which `DiceRolled` repeats to the table: it
  only changes how the throw looks, never the dice. Older clients reload.
- Protocol version 12 changes the values of `pawn`: six figurines made way for six
  pieces (`scooter`, `suitcase`, `balloon`, `train`, `globe`, `ship`). Older clients
  reload; a room saved with a former value sends the piece that replaces it.
- Protocol version 11 opens seats 4 to 7 and adds `claim-seat`, `decline-claim`,
  `replace-bot-local`, `choose-pawn`, `consider` / `considering`,
  `lobby.waiting[n].wants`, `lobby.seats[n].pawn`, `absent` and `missed`, the
  `here` message and close codes 4004 and 4005; older clients reload.
- Protocol version 10 adds the public `PurchaseUnaffordable {seat, tile,
  purchase: "buy" | "buyout", price}` event, which changes no state; older
  clients reload.
- Protocol version 9 adds lobby `bot-difficulty {seat, difficulty}` with
  `difficulty: "easy" | "medium" | "hard"`. Only the leader can change a real
  bot before starting (`host-only`, `not-a-bot`, `game-already-started`). A lobby
  bot reports its effective `botDifficulty`; humans and empty places omit it.
  Explicit seat choices survive room-default changes, a new place at the start, reload and
  return to the lobby. Unselected bots follow the room default until starting;
  each bot's actual level is then frozen in `players[n].botDifficulty`. Human
  replacements clear an individual level and disconnect takeover uses the
  match's frozen default. Missing saved player levels use match config, then
  Medium. Strict validation rejects other levels and seat indices. Older clients
  receive an update or incompatible-response error and must refresh; no state or
  rules version changes.
- Protocol version 9 adds `botDifficulty: "easy" | "medium" | "hard"` to strict
  room settings, lobby config and new match config. Missing settings default to
  `medium`; unmarked saved matches keep Medium decisions. The room leader can
  change this shared default only before starting. Temporary disconnect
  replacements use the frozen match config. Older clients receive an
  update or incompatible-response error and must refresh before resuming. No
  state or rules version changes.
- Protocol version 8 accepts `timeLimitMinutes: null` in room creation and lobby
  settings for unlimited games, or a whole-minute duration of at least 15,
  including durations above 120 (such as 200).
  Decision time accepts whole seconds from 10 to 60. Omitted duration still defaults to 120 minutes.
  Public config preserves null and `matchDeadline` is null; neither time nor
  round limits end these games. Older clients reload before reading this setting.
- Protocol version 7 adds the `PowerCut {seat, tile, untilLap}`,
  `ShieldRaised {seat, tile}`, `ShieldBroken {seat, tile}` (the attacker's seat)
  and `PropertyGiven {seat, to, tile}` events, an optional `shielded: true` and
  `powerCutUntilLap` on a property, an optional `roll` (1-6) on `CardDrawn` for
  Detour and Tailwind, and the lobby's `chanceRule`; older clients reload.
  Protocol version 6 adds the kept `Escape` card and `UseEscapeCard` intent;
  older clients reload before receiving the new held-card value. Version 5 adds `RequestPause`, `VotePause {accept}` and `ResumeGame`,
  public `pause` / `pauseCooldownUntil`, and `PauseChanged` / `GameResumed` events;
  older clients reload. Version 4 adds leaders, waiting members and local players
  (nullable
  `you.seat`, `lobby.locked`, `lobby.waiting`, `seats[n].controller`); older
  clients reload. Version 3 reloaded clients before the regrouped board.
  New rooms freeze rules version 17 (eight places) with `boardRule: "country"`,
  `economyRule: "reference"`, `hotelPurchaseRule: "staged-hotels"`,
  `sellBackPercent: 100`, `sellBeyondDebt: true`, `debtLimitedToAssets: true`, `worldTourRule: "free-and-own"`,
  `resortFestivals: false`,
  `fourResortRent: true`, `buildAfterBuyout: true`, `escapeCard: true`,
  `chanceRule: "reworked"`, `startLandingBonus: true`, `startExtraRoll: true`,
  `powerCutLaps: 1`, `shieldRule: "laps"`, `unusableCardPay: true`,
  `turnOrderRule: "clockwise"` and
  `festivalDistribution: "spread"`. The optional open-ended sale marker is
  server-owned: version-13 and older lobbies report `false` and end a forced sale at
  zero cash. No new protocol version is required, because the extra decision
  reuses the existing `sell` pending and the `Decline` intent. The optional festival-distribution selector
  is server-owned: version-11 and older lobbies use `"random"`, preserving their
  original draw. Existing active snapshots retain their saved festival tiles;
  older snapshots may omit this marker. No new event or protocol version is
  required because clients render the authoritative `festivalTiles`. The optional order
  selector is server-owned: version-10 and older lobbies report `"shuffled"`.
  `GameCreated.state.startingTurnOrder` contains the selected starter first,
  followed by the fixed clockwise cycle. Its initial pending deadline reserves
  the 4.5-second opening wheel before the ordinary decision window; reconnect
  snapshots do not replay that reveal. Version-9 lobbies report
  `chanceRule: "original"`;
  older rooms also omit or freeze `escapeCard: false` and retain the original
  16-card deck. Version-7 lobbies report both
  booleans as `false`. The optional festival marker preserves version-4/5/6 rooms
  (cities and resorts); missing markers follow the saved economy. Lobbies before
  version 6 report `worldTourRule: "free-first"`. Existing version-2/3 rooms keep the legacy board,
  prototype economy and their original construction, travel and sale rules.
  The optional `startLandingBonus` marker is server-owned: rooms through version
  12 omit it or report `false`, preserving their flat Start salary.
  The optional `startExtraRoll` and `powerCutLaps` markers are server-owned too:
  rooms through version 14 omit them or report `false` and `3`. A `roll` pending may
  carry `again: "double" | "start" | "card"`, the reason for an extra roll; it is
  absent on a turn's first roll and on decisions saved before the field existed.
  The optional `debtLimitedToAssets` marker is server-owned: rooms through version 15
  omit it or report `false`, and their `PlayerBankrupt` never carries `debt`.
  The optional `shieldRule` and `unusableCardPay` markers are server-owned too: rooms
  through version 16 omit them or report `"one-attack"` and `false`.
  The `hotelsAllowed` room setting defaults to `true`; a saved room or snapshot
  without it keeps Hotels.
  Lobby snapshots expose their frozen rule markers separately from room settings.
  The strict room-setting schema never accepts internal rule markers; clients
  derive legal construction, travel and sale choices from the shared engine.
- Game actions use PascalCase: `Roll`, `PayIsland`, `UseEscapeCard`, `Travel`, `Decline`, `Buy`,
  `Build`, `Buyout`, `Sell`, `SellMany`, `ChooseHost`, `ChooseTarget`, `UseRentCard`. The engine's
  `legalActions` supplies the choices; tile indices are 0..31; reference rooms use levels 0..4 and legacy prototype rooms retain 0..5.
- `SellMany {tiles}` sells two or more properties of a forced sale with one
  confirmation, in the given order; a single property keeps `Sell`. It is all or
  nothing: one unknown, repeated or foreign tile refuses the whole intent, and the
  accepted group is one persisted batch with one `PropertySold` per property and one
  next decision. Everything named is sold, even past the debt, so a room that closes
  a sale at zero cash (`sellBeyondDebt` false or missing) answers `illegal-action`.
  Its combinations stay out of `legalActions`; `isLegalAction` checks them, for the
  room and the client alike. Bots and timeouts keep selling one property at a time.
  It only adds an accepted intent, so it needs no new protocol version.
- Each intent has an id and `atSeq`; duplicates, stale state, wrong seats, malformed
  actions, and actions during pending entropy are rejected. An accepted intent moves the
  sequence on, so the same message again is `stale`; its id with a fresh sequence is
  `duplicate` during the next sixteen actions. Pause actions keep
  these checks and device/local-seat authorization, but may be sent off turn.
  Play goes on during a vote, so `RequestPause` and `VotePause` also accept an older
  `atSeq`: a move the player had not seen yet does not refuse them.
  A solo human pauses immediately; several humans require unanimous acceptance
  within 30 seconds while gameplay continues. Permanent bots, bankrupt players
  and waiting members have no vote; disconnected humans still do. A multiplayer
  request starts the shared five-minute cooldown. Rejection or expiry clears the
  vote without stopping play. Any eligible human can resume an accepted pause.
  Gameplay intents while paused get `game-paused`; a request during cooldown
  gets `pause-cooldown`. Votes are outside `legalActions`, which lists turn choices.
  Starting a pause after a spent decision applies its default and rejects the
  stale request; match expiry wins over a new request. Pending dice get
  `randomness-pending` for pause intents and defer vote expiry until that roll
  resolves, preserving the commitment sequence.
- `randomness {status,commitment?,proof?,message?}` carries the persisted roll
  context and resolved receipt of a roll that has to wait. New-room defaults use
  immediate server Web Crypto: no beacon fetch, null round/chain/signature,
  `verified: false`. Such a roll waits for nothing, so its only message is `events`,
  with the receipt in `proofs`, then the `ack`. Until December 2026 it also sent
  `committed` before and `resolved` after; clients of any build take the receipt from
  `proofs`. If the roll fails, `randomness` says `error` and the room tries the same
  commitment again every five seconds. Saved drand rooms retain their future-round
  commitment, waiting/error status and verified proof; their committed round is
  unchanged on retry. The wire shapes remain compatible.
- `events {fromSeq,toSeq,events,proofs?}` drives the shared reducer and Director.
  `CardDrawn` records a uniform draw without replacement using fresh server
  `EngineContext.chanceEntropy`, independent of seeded setup. A Detour or
  Tailwind die takes the next entropy word and travels as `roll`. This also handles
  saved decks without a protocol, state schema or rules-version bump. Snapshots
  expose no remaining deck, seed, Chance entropy, hidden resolution queue or
  session token. Replay restores saved draws rather than drawing again.
- Presence derives from live hibernatable sockets. A disconnected human has a
  60-second grace period before server bot takeover; reconnect restores control.
  After a restart that dropped every socket, the grace of those who are missing
  starts when the first player reconnects or at the next alarm. An accepted pause
  schedules no alarm of its own: with no grace already running, it starts when a
  player reconnects.
- With no open player sockets, a room sleeps instead of simulating bots. Once the grace
  of the last player to go is over, it pauses the match, dated from that departure,
  whether they quit or only disconnected. Any pause retains its decision and
  match budgets: resume shifts both deadlines by the elapsed pause duration. When the pause cut an
  animation short, the decision deadline also moves by what must play again (8 s at
  most; see [GAME_DESIGN.md](GAME_DESIGN.md)).
  A paused match without players stays paused for seven days and any reconnect restores
  that pause. A reconnect within the grace of the last player finds the match running,
  with its original deadlines: it may therefore encounter an already expired decision or
  a finished match.
- A connection to a room that no longer exists is refused with 401, which a browser
  cannot tell from a network failure. The client then reads `GET /api/rooms/:roomCode`
  after the first and the last refused attempt: a 404 `room-not-found` ends the
  retries with the expired-room message. Any other answer keeps them going.
- A capability outlives the tab that received it: the browser keeps it for seven days and
  the home screen offers that seat again after reading the same route. A seat given away
  or removed meanwhile answers the connection with 4004 or 4003, as for any return. See
  [ARCHITECTURE.md](ARCHITECTURE.md#coming-back-to-a-seat).
- Create/join failures use JSON errors. `room-storage-limit` (503) identifies the
  verified Cloudflare SQLite free-tier write-limit error; other internal failures
  use `room-service-unavailable` (503). A platform response can still be text or
  HTML, so the client validates all responses before storing seat credentials.
- One device has at most two sockets in a room, and a new one always gets in. The
  one it replaces never sent `sync`, or else has been silent for the longest; it
  closes with code 4005, and the client then offers to reconnect instead of trying
  by itself. A dropped network can leave dead sockets behind, which must not keep
  their owner out.
- A WebSocket upgrade is not a successful reconnect: only a valid `welcome`
  enables actions and resets the retry budget. Failed attempts stop after five
  retries, and start over when the page is looked at again. A page that was hidden for
  three seconds or more, or whose network changed, sends `ping` on its return: a phone
  that slept can hold a connection that looks open and is dead. Without an answer
  within three seconds it connects again. Expired/refused sockets stop immediately.
  After 4003, `Left room` or
  `Room expired` the client also forgets the capability and offers only the home
  screen; other 1008 closes keep the place, so it still offers to reconnect. Recovery
  requests coalesce until the snapshot arrives and pending command timers clear on
  disconnect.

The prototype client requests a fresh snapshot on reconnect rather than buffering
offline actions. Chat, emotes, accounts, matchmaking and spectator messages in the
launch sketches below remain unimplemented.

The creation gates stop one abusive connection, without a limit shared by all players.
Cloudflare's edge counters are local to each location and eventually consistent. Many
connections at once can still create many rooms: this guarantees neither DDoS
resistance nor a bounded bill.

## Principles

- **Intents up, events down.** The client asks (`intent`); only the server decides.
- **Monotonic `seq`.** Every game event has its own server sequence number; an
  `events` message carries the contiguous range `fromSeq..toSeq`. The client applies
  events strictly in order and remembers `lastSeq`.
- **Stale intents are rejected, so retries are safe.** Each intent carries a
  client-generated `id` and `atSeq`, the latest event `seq` the client had received
  from the server (its `serverState`, not the lagging `viewState`) when the player
  acted. The server rejects it with `stale` unless `atSeq` equals its current `seq`
  (a pause request and its votes may be older: they depend on no move).
  A double-tap, a retry, or an intent that arrives after the situation moved on
  (timeout, bot takeover) therefore never applies twice or to the wrong decision.
  The server answers each `id` with `ack` or `reject`.
- **No offline queue.** The client never buffers game messages while disconnected
  (`partysocket` option `maxEnqueuedMessages: 0`; action buttons are disabled while
  the socket is not open). `partysocket` would otherwise flush queued messages on
  reconnect *before* the `open` handler sends `sync`.
- **State is recoverable.** Any client can be thrown away and rebuilt from a snapshot.

## Client → server

```ts
type ClientMessage =
  | { type: "sync"; lastSeq: number | null }          // must be the first message after (re)connect
  | { type: "intent"; id: string; atSeq: number; action: Action } // game actions, see below
  | { type: "lobby"; id: string; op: LobbyOp }        // pick seat/color, add bot, start (host only)
  | { type: "emote"; emote: EmoteId }
  | { type: "chat"; text: string }                    // ≤ 120 chars, private rooms only
  | { type: "ping"; t: number };

type Action =
  | { type: "roll" } // historical sketch; executable prototype uses PascalCase Roll
  | { type: "buy"; tile: TileId; level: 0 | 1 | 2 | 3 }
  | { type: "build"; tile: TileId; level: 1 | 2 | 3 | 4 }
  | { type: "buyout"; tile: TileId }
  | { type: "decline" }                               // skip current optional decision
  | { type: "useCard"; card: "angel" | "coupon" }     // only while a rent-card decision is pending
  | { type: "chooseTile"; tile: TileId }              // championship host, travel, card target
  | { type: "leaveIsland"; method: "pay" | "roll" }
  | { type: "sell"; tiles: TileId[] };                // forced-sell phase
```

There is no `endTurn`: a turn ends automatically once no decision is pending and no
extra roll is due. The DO ignores every message on a socket until that socket has
sent `sync` (tracked in its attachment).

## Server → client

```ts
type ServerMessage =
  | { type: "welcome"; protocolVersion: number; you: { seat: Seat | null; userId: string }; seq: number; snapshot: Snapshot | null }
  | { type: "events"; fromSeq: number; toSeq: number; events: GameEvent[] }
  | { type: "ack"; id: string }
  | { type: "reject"; id: string; reason: RuleError | "stale" | "not-your-turn" }
  | { type: "lobby"; lobby: LobbyState }
  | { type: "presence"; seat: Seat; status: "online" | "away" | "bot" }
  | { type: "emote"; seat: Seat; emote: EmoteId }
  | { type: "chat"; seat: Seat; text: string }
  | { type: "pong"; t: number; serverNow: number };   // clock offset, for the shared music
```

`welcome` is **always** the first message the server sends on a socket, on first
connect and on every reconnect, so the client checks `protocolVersion` before it
applies anything. `snapshot` is `null` when the server can replay the gap: the
missing events follow immediately in an `events` message. Current `lobby` and
`presence` messages follow as well.

`Snapshot` = `toPublic(GameState)` (no PRNG state, no deck order), including
`turnOrder` and the current `pending` decision with its `deadline`. Protocol 5
also includes `pause: null | {kind: "vote", requestedBy, requiredSeats,
acceptedSeats, deadline} | {kind: "paused", requestedBy, startedAt, unattended?, vote?}` and the
real-time `pauseCooldownUntil` timestamp. `unattended: true` marks a pause that nobody
asked for, because every player was gone; `requestedBy` then names the first human still
in the game, and `vote` keeps the vote that was open. The room ends such a pause itself,
with `GameResumed` (and `PauseChanged` for that vote), when a player's first `sync` comes
less than 60 s after `startedAt`; their `welcome` already shows the match going on. After
that time it waits for `ResumeGame`, which ends the vote as well. A paused snapshot keeps the stored deadlines;
remaining decision and match budgets are measured at `pause.startedAt` until resume.
`PauseChanged {pause, pauseCooldownUntil}` replaces the pause status.
`GameResumed {seat, pending, matchDeadline}` clears it and supplies the complete
shifted deadlines, so replay and reconnect recover the same remaining time.

## Game events

Events are small, past-tense facts. Each one maps to exactly one Director handler
on the client (see [ANIMATION.md](ANIMATION.md)) and is folded into state by the
shared reducer `applyEvent` (see [GAME_DESIGN.md](GAME_DESIGN.md#engine-contract)).
Events must be complete: the reducer never re-derives a rule. Each money movement
appears in exactly one event, and `MoneyTransferred` is only for movements without
a dedicated event (tax, card effects, Island and World Tour fees). This list is the
v0.1 draft; it grows with the engine, and the reducer property test decides when it
is complete.

The current prototype also emits a legacy absolute `cash` field on `SalaryPaid`
for compatibility with previously opened clients. The shared reducer uses only
`amount` to credit player cash and debit the bank; it does not trust that redundant
balance. Existing valid events replay identically, so this calculation correction
requires no protocol, state or rules version change.

```ts
type InstantWinKind = "triple-monopoly" | "line-monopoly" | "resort-monopoly";
type WinKind = "last-standing" | InstantWinKind | "round-limit";

type GameEvent =
  | { type: "GameStarted"; turnOrder: Seat[]; startingCash: number }
  | { type: "TurnStarted"; seat: Seat; round: number; deadline: number }
  | { type: "DiceRolled"; seat: Seat; dice: [Die, Die]; isDouble: boolean; purpose: "move" | "escape" }
  | { type: "PawnMoved"; seat: Seat; path: TileId[]; mode: "walk" | "teleport" | "backward" }
  | { type: "SalaryPaid"; seat: Seat; amount: number }    // one per Start crossing = one lap
  | { type: "DecisionRequested"; pending: Pending; deadline: number }
  | { type: "PropertyBought"; seat: Seat; tile: TileId; level: Level; cost: number }
  | { type: "PropertyUpgraded"; seat: Seat; tile: TileId; from: Level; to: Level; cost: number } // cost 0 = Contractor
  | { type: "RentPaid"; from: Seat; to: Seat; tile: TileId; amount: number; multiplier: number } // amount after any card
  | { type: "BoughtOut"; buyer: Seat; seller: Seat; tile: TileId; price: number }
  | { type: "CardDrawn"; seat: Seat; card: CardId }
  | { type: "CardUsed"; seat: Seat; card: CardId }
  | { type: "MoneyTransferred"; from: Seat | "bank"; to: Seat | "bank"; amount: number; reason: MoneyReason }
  | { type: "PropertyDowngraded"; tile: TileId; from: Level; to: Level; cause: "earthquake" }
  | { type: "PropertiesSwapped"; a: { seat: Seat; tile: TileId }; b: { seat: Seat; tile: TileId } } // levels move with tiles
  | { type: "PropertySold"; seat: Seat; tile: TileId; refund: number }
  | { type: "ChampionshipHosted"; seat: Seat; tile: TileId; multiplier: number }
  | { type: "ChampionshipCleared"; tile: TileId; reason: "owner-change" | "sold" | "landmark" }
  | { type: "TravelOption"; seat: Seat; available: boolean } // World Tour option granted / used or expired
  | { type: "SentToIsland"; seat: Seat; reason: "tile" | "card" | "triple-double" }
  | { type: "IslandEscapeFailed"; seat: Seat; islandTurns: number }
  | { type: "LeftIsland"; seat: Seat; method: "pay" | "doubles" | "released" | "card" }
  | { type: "PlayerBankrupt"; seat: Seat; creditor: Seat | null; writtenOff: number; // bank absorbs writtenOff
      debt?: { owed: number; paid: number } } // another player received only what was left
  | { type: "MonopolyThreat"; seat: Seat; kind: InstantWinKind; missingTiles: TileId[] } // UI warning
  | { type: "GameOver"; winner: Seat; kind: WinKind; standings: Standing[] };        // always exactly one winner
```

`MonopolyThreat` exists purely for drama: the client flashes the missing tiles so
opponents know to block. A Guardian Angel or Coupon is offered through a
`DecisionRequested` (`pending.kind: "rentCard"`) before `RentPaid`; if used, a
`CardUsed` precedes the `RentPaid` carrying the reduced amount.
An Escape card is offered only through an Island decision to the player holding
it. `CardUsed {card: "Escape"}` precedes `LeftIsland {method: "card"}` and a normal
roll decision. Escape is never offered as rent protection.

## Connection lifecycle

```mermaid
sequenceDiagram
  participant C as Client
  participant W as Worker
  participant DO as GameRoom

  C->>W: GET /ws/room/K7QP2X (Upgrade, session cookie)
  W->>W: check Origin, verify cookie → userId
  W->>DO: fetch(req + x-user-id)
  DO->>DO: room not initialized? → reject (no room is created by connecting)
  DO-->>C: 101 Switching Protocols (acceptWebSocket, attachment {userId, seat, synced: false})
  C->>DO: sync {lastSeq: null}
  DO-->>C: welcome {protocolVersion, seq: n, snapshot}
  loop game
    C->>DO: intent {id, atSeq, action}
    DO-->>C: ack {id}  (or reject {id, "stale"} if atSeq ≠ seq)
    DO-->>C: events {fromSeq, toSeq, events}
  end
  Note over C,DO: connection drops (network, or a deploy restarting the DO)
  C->>W: reconnect (partysocket backoff, no queued intents)
  C->>DO: sync {lastSeq: 118}
  DO-->>C: welcome {protocolVersion, seq: 131, snapshot: null}
  DO-->>C: events {fromSeq:119, toSeq:131, ...}  (or welcome with a snapshot if the gap is > 500)
```

## Matchmaker (`/ws/queue/:mode`)

A separate, short-lived socket per waiting player:

```ts
type QueueClientMessage = { type: "leave" } | { type: "ping"; t: number };
type QueueServerMessage =
  | { type: "queued"; mode: string; since: number }
  | { type: "matched"; roomCode: string }; // server then closes with 1000; client opens /ws/room/:code
```

## Limits (enforced in the DO)

| Limit | Value |
| --- | --- |
| Max frame size | 4 KB inbound |
| Rate | 20 msgs/s per socket, burst 40 → close with 1008 on abuse |
| Chat | 120 chars, 1 msg / 2 s |
| Replay window | last 500 events; older gaps get a snapshot |

## Versioning

`welcome` includes `protocolVersion`. On mismatch the client stops, says that the
game was updated and asks the player to refresh the page, which always loads the
latest build. Never deploy a protocol change that old clients can misread silently -
bump the version.

Every deploy restarts the Durable Objects and drops their WebSockets, so every open
client reconnects to the new code within seconds. That reconnect's `welcome` is
where a mismatch is caught, which is why `welcome` is never skipped. A deploy also
removes the previous build's hashed chunks: an old client that did not fetch the
match yet gets a failed import. `useMatchView` in `App.tsx` then opens the page again
once when a match starts, and the player keeps their seat.
