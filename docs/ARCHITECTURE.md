# Architecture

## Implemented prototype boundary

The first playable slice uses a Worker and one SQLite-backed GameRoom per private
room of two to eight seats. A room outlives its matches: its leader can return
everyone to the lobby and start again. It stores state, events, proof receipts, commands and timers in
that room. Create/join issues a cryptographically random seat capability; only its
hash is stored. The WebSocket sends the token in `Sec-WebSocket-Protocol`, never
the URL. Each tab keeps its own in sessionStorage, so refresh restores its seat,
and the browser remembers it for a player who closed that tab, or whose phone closed it
(see [Coming back to a seat](#coming-back-to-a-seat)). Accounts, Turnstile, signed cookies, D1 results and R2 replay
archives below remain the planned launch architecture rather than implemented auth.

`POST /api/rooms` has no limit shared by all players. Each internet connection has its
own: an IPv4 address, or the /64 network of an IPv6 one, read from `CF-Connecting-IP`,
which Cloudflare sets itself. Three gates follow each other:

1. `ROOM_CREATION_SOURCE_RATE_LIMIT`, 120 requests per minute for one connection. It
   comes first, so a connection that spams cannot use up the next one.
2. `ROOM_CREATION_RATE_LIMIT`, fixed key `room-creation`, 1,200 requests per minute per
   Cloudflare location: a flood guard far above real traffic.
3. After body validation, the Matchmaker named after the connection: 100 rooms at once,
   then one more a minute. An admission is spent on the attempt, even if room
   initialization later fails; collision retries share it.

The names are SHA-256 digests, so the address itself is written nowhere, and an alarm
deletes the Matchmaker's record once the allowance is whole again. A request without
that header, or from the computer that serves the game, passes only the second gate.
A request from another Origin is refused before it is counted; one without an Origin
header is allowed.

These gates do not apply to joins, reconnects or gameplay. Joining, looking up or
showing a room and adding a device to a place have two edge limits of their own,
`ROOM_ENTRY_RATE_LIMIT` per room code and `ROOM_SEARCH_RATE_LIMIT` per location;
connecting and leaving have none. Denials return JSON 429 with `Retry-After` and `Cache-Control: no-store`; gate failures return JSON 503.
Health endpoints answer in the Worker without looking up any Durable Object.
The edge limits are location-local and eventually consistent. Together the gates stop
one abusive connection; they do not guarantee DDoS resistance or bound the bill. See
[CLOUDFLARE_OPERATIONS.md](CLOUDFLARE_OPERATIONS.md#room-allocation-controls).

Besides `seats`, the room stores a `members` table (people waiting for a place:
an approval, the seat of a bot or an absent player, or the next game, each with a
capability hash) and a
`local_seats` table (players sharing a device with a controller seat; they have no
token of their own). `meta` holds the leader seat (`host`, default 0 for older
rooms) and the `locked` flag, plus four kinds of keys about people who are gone:
`takeover:<seat>` once a grace ran out, `missed:<seat>` for the decisions a connected
device let run out in a row (how many, since when and until when),
`replaced:<token hash>` with the name of whoever has that person's place now, and
`removed:<token hash>` with the reason the leader sent that person away. The last two
stay until the room is deleted, and only the 32 newest `removed:` keys are kept; they
answer that one capability, so coming back with a new one is not affected.
`asking:<screen>` marks a television at the door of a locked room, `arriving:<member>` marks someone who joined the
waiting list and has not connected yet, and `allowances` holds what each device and the
room may still change (`change-allowance.ts`): it is written with the change it pays
for, so it survives a reconnection and a sleep of the room. Three more tables hold
the screens and the devices (see [Televisions and phones](#televisions-and-phones)). All five are created with the room; a room
saved before them gains them with `IF NOT EXISTS` when it next wakes (unknown
rooms still allocate nothing), so saved rooms need no state migration. Sockets are matched to seats and
members through their attachments rather than tags, so a waiting member's socket
stays open when that person takes a place. Spectating members and screens do not count
as an audience: with only them connected, the room sleeps like an abandoned match.

Explicit departure uses a capability-authenticated HTTP request, even while the
socket reconnects. A player who has another device connected only leaves from this one.
Otherwise, in a lobby it releases the device's own and local places,
revokes its capability, closes all its sockets and transfers the persisted leader
to another person with their own device. The others keep their lobby places, and
bots and local players can be added in any open one. A match needs its four corners
first, so its start moves players from the last four places into the corners nobody
chose. Capabilities remain valid; the leader, local controllers, commands and socket
attachments follow their players, and connected devices receive a new welcome with
their current seat. Waiting members may leave too. Released places admit connected,
approved members; with no devices left, the room unlocks and its next seated person
becomes leader. Ordinary socket disconnection keeps
places and leadership for recovery. During a match, departure closes the device's
sockets but preserves its places, match state and usual reconnect grace. The leader
can then give the place of a device that is gone to somebody else. The room checks
it in the same synchronous step that stores the change, so a player who comes back
is either seen in time or arrives after it. A leader who is gone during a match, or
on its results, passes the role on clockwise. See [PROTOCOL.md](PROTOCOL.md).

Persisted alarms drive bots, decision deadlines, disconnect grace, real-time match
expiry and pause-vote expiry. New-room rolls resolve immediately through server Web Crypto, without a
network fetch. Legacy drand-round alarms remain supported: a saved commitment
survives retry/reconnect and keeps its original source. See [RANDOMNESS.md](RANDOMNESS.md).
Each lobby bot can keep an individual `botDifficulty` choice on its seat row.
Unselected bots follow the room default; changing that default preserves explicit
choices. Starting freezes each bot's effective level in its public player state
and seat row, so returning to the lobby retains it. Taking a corner at the start
moves the entire seat row, including its level. Humans carry no individual bot level; taking a bot's
place clears that field, and temporary disconnect replacements use the frozen
match default. The same engine `botAction` policy reads only public state and
legal actions. Missing player fields use match config, then Medium.
New rooms create the nullable `seats.bot_difficulty` column. Existing rooms gain
it only when a bot choice is saved, a match starts or a bot is replaced by a
human; reads and constructor wake-ups do not change that schema. Protocol version
9 requires stale clients to refresh; no state migration or rules-version change
is required. See
[BOT_DIFFICULTY.md](BOT_DIFFICULTY.md) for the proposal and its evaluation limits.
Live Chance draws receive fresh Web Crypto through `EngineContext.chanceEntropy`
and select uniformly among remaining cards with rejection sampling, without
replacement. This is independent of seeded setup and applies to saved decks without
a state schema or rules-version bump; seeded draws remain a simulation fallback.
When no player socket remains open, the room stops bot moves, decision alarms
and entropy retries. It retains the real match deadline and each disconnect grace
timer, then expires normally; reconnect restores the pending work without moving
either deadline. Clock sync reads no SQL, unchanged timers are not rewritten and
the platform alarm is moved only when it would ring too late. See
[CLOUDFLARE_OPERATIONS.md](CLOUDFLARE_OPERATIONS.md) for the write-quota incident and
measured regressions.
State version 3 adds public pause and cooldown fields; the migration ladder gives
older states `pause: null` and `pauseCooldownUntil: 0` without changing their frozen
rules. Protocol version 5 makes older clients reload before interpreting pause events.

A solo human pauses immediately. With several non-bankrupt human players, an
engine-owned 30-second vote requires every human seat, including local players and
disconnected humans under temporary bot takeover. The game continues until they
all accept; rejection or expiry clears the vote. Multiplayer requests share a
five-minute room cooldown measured in real time from the request. Waiting members
and permanent bots cannot vote. A place cannot change hands during a vote, so the
people it asked stay the same; an accepted pause allows it.

An accepted pause persists its start time and removes gameplay alarms: match end,
decision, bot and entropy. The engine rejects gameplay intents while paused. On
resume it emits the replacement decision and match deadlines shifted by the pause
duration, the decision's also by the animation that plays again; any eligible human can resume, on or off turn. Grace alarms keep running.
A reconnect or eviction restores the same pause.

A match that everybody leaves pauses at once, in the step that takes the last seated
socket away: `pauseUnattended` stores a pause marked `unattended`, dated from that
departure, and every television and spectator hears it. Closing a tab, losing the network
and quitting all count the same; a television without a seat and a spectator are nobody.
While one player stays connected nothing pauses, and the others have their 60 s grace.
A reload, a phone that locks, a change of network or a deploy lasts seconds, so the match
goes on by itself (`resumeUnattended`) when a player's page asks for the room again less
than 60 s after the pause began, with all the time given back as `ResumeGame` does. It
does so before their `welcome`: they never see that pause. An open vote is stored in the
pause and goes on with the time it had. Later than that, the match stays paused and shows
its menu and button. A pause that players asked for never ends by itself.

After five such returns in a row without a move in between, the sixth finds the pause
too. A page that reloads without end then writes no more than its grace timers.

The `abandoned` timer keeps any paused room without players
for seven days, its clocks stopped; whoever comes back within that time finds the pause
and all the remaining time, and can resume. A match whose humans are all bankrupt does
not pause, since nobody could resume it, and neither does a room with a pending legacy
dice commitment: those keep their original deadline. When that roll lands in an empty
room, the match pauses behind it.

A restart drops every socket without telling the room. A running match knows at the first
sign it gets: a player's connection plays on, while a television, a spectator or an alarm
that comes first pauses it. A pause with players connected schedules no alarm of its own:
after a restart, only a grace that was already running wakes the room. Otherwise it
sleeps, still paused, until somebody reconnects, which starts the grace of the others.

Pending legacy dice block all pause intents. While a commitment is unresolved,
vote expiry waits as well, keeping the committed event sequence unchanged. Dice
resolution clears an expired vote in the same persisted event batch as its result;
no late acceptance can count and the commitment/proof remains unchanged.
New rooms freeze rules version 17: eight places, country-grouped board, reference economy,
staged hotels, World Tour flights to free or own properties, a 200 k rent for
four resorts, a build offer after a buyout, a keepable Island Escape card,
the reworked Chance deck, clockwise seat order from a random starter,
country-spread festivals, 150% salary and an extra roll for landing exactly on
Start, a one-lap Power Cut, optional extra sales after clearing a debt, a creditor paid
only what a bankrupt player was worth, a three-lap Shield that also stops buyouts and
100 k for a helpful card without a target. Rooms through version 16 keep the Shield that
breaks on one attack and pay nothing for such a card. Rooms through version 15 pay that
creditor in full. Rooms through version 14 keep the four places
they were created with (`placesOf()`), in the lobby and in their next matches.
Rooms through version 13 stop selling once solvent.
Rooms through version 12 retain their flat Start salary. Rooms through version 11
retain their unrestricted festival shuffle.
Rooms through version 10 keep their original shuffled order. Version-9 rooms
keep the original sixteen cards plus
Escape; version-8 and older rooms retain their original sixteen-card deck,
without that card. Version-6 rooms pay four resorts
like three and offer no build after a buyout; version-5 rooms also keep flights
to own properties only when none is free.
Existing version-2/3 rooms retain the original board, prototype
prices, travel and sale rules; version 2 also keeps its original hotel progression.
The competing unshipped version-4 definitions are not silently guessed. Unknown
or contradictory saved markers are rejected before a room can change rules.

The React client lazy-loads the Three.js/R3F board and uses a Director to advance
the rendered state separately from authoritative state. Once a board is drawn and the
page is calm, `client/preload.ts` fetches what a match needs, one file at a time (see
[PERFORMANCE.md](PERFORMANCE.md#opening-a-match---24-december-2026)). Original procedural
geometry avoids an external asset dependency. No production deploy is implied by
local verification.

Polytour is one Cloudflare Worker that serves the web client, an HTTP API, and
WebSocket upgrades. Each live match is a `GameRoom` Durable Object: a single-threaded,
strongly consistent actor that owns the game state, the players' sockets, and the
turn timers. Everything that outlives a match (accounts, results, ratings) goes to D1.

## Televisions and phones

Two separate ideas make every combination of the [README](../README.md#ways-to-play)
work, several at the same table included. The room knows **who a device plays for**;
each tab decides **what it shows**.

| Who a device plays for | Where the room keeps it | What it may do |
| --- | --- | --- |
| The device a player came with | `seats.token_hash` | Everything for its seat and for the local players of its screen |
| A device they added, three at most | `devices`: id, seat, token hash | The same |
| A screen, such as a television, four at most | `screens`: id, token hash | See the match, and lock the room. Every other intent and operation gets `not-seated` |

A tab shows the whole game (`board`), only its player's answers and affairs
(`controller`, a phone in front of a television) or the table for the people around it
(`tv`). That choice lives in `client/display.ts` and sessionStorage, can change at any
time and never touches the state of a match. The room hears one thing about it: a
player's device says `display {tv: true}` while it shows the table, which it remembers in
the socket's attachment. A screen always shows the table.

**Adding a device.** A player's device asks for a code, and shows it as a QR code to its
own player. The room stores a hash of it in `links` (one per seat, ten minutes, one use)
and gives whoever posts it a new capability for that seat. The code is used up when that
device connects, not when it is scanned: a lost answer only takes another scan. The key travels behind the
hash of the address, which browsers do not send, then in the body of `POST /link`: it is
in no log, no referrer and no public message. For a player who shares somebody's screen
the same code moves the seat to their own phone, during a match too, and leaves money,
cities and turn as they are. It moves when the phone connects: until then the screen they
share still answers for them. A phone that was waiting in line for that room gives its
place in line up, so that nobody sits down twice in the next lobby.

**The door of a filmed room.** Thousands of people can read a code on a stream. While
Streamer is on, `client/ui/door.ts` keeps the room locked from the leader's device or from
the television, and `HoldToShow` shows the code only while it is held. The Streamer of a
leader counts for the whole room (`lobby.streamer`): a friend's screen can be in the
picture too, so everybody's hides the code, and their own preference stays as it was. A
device that joins or reloads hides it as well until its first `lobby` has arrived. In a
locked room the
leader accepts each person and each television (`asking:<screen>`). The lock stops nobody
while no person leads, or a table opened on a television could never start.

**Who answers.** All of a player's devices can, and the engine takes the first legal
answer. A television in a player's hands (a PC plugged into it) gives the answers to their
phone, and takes them back when `tvOnly` says that nothing else can answer: the phone is
disconnected, or it let the last decision run out and has been silent since. The second
case matters because a phone whose battery dies does not close its socket, and nothing in
the platform promises to notice it soon.

**When a device goes.** A seat is online while one of its devices is: grace, absence and
bot takeover look at all of them together. When a player leaves from one device while
another is connected, only that device goes. During a match it keeps its capability: the
other one may be a phone in a pocket with an empty battery, and the home screen offers the
match again on both. In a lobby it is out for good. If it is the one they came with, the
first connected one takes over its row in `seats`, and with it the local players. Filling a
seat with somebody else, or freeing it, deletes its devices and codes. A device or a
screen that made way for a newer one, or was disconnected, hears why when it returns.

**In step.** A phone has no board and used to count the time each event takes, from when
it reached the phone. A television that still loads its board is seconds behind that, so
the phone named the first player before the wheel had turned. Now the television says
`shown` and the phone waits for it before it tells the first player, a throw or a card.
`client/net/in-step.ts` holds what both have said and `use-in-step.ts` connects it to the
room; the Director numbers the events and reports each one once its result is on screen,
at its end at the latest. A phone that hears of a later event leaves the current one, so
the two meet again at every roll. It is never stuck: it waits five seconds longer than its
own time (thirteen for the wheel, whose board may still load), then goes on by itself, and
does not wait again until that television speaks. A television that is hidden or gone
sends it back to its own clock at once.

The television also tells the phones how late its music is, and they play theirs at the
same place: a television cannot be moved without a silence, a phone can. See
[ANIMATION.md](ANIMATION.md#sound).

In the same way anybody who plays passes on a card, a note or an announcement for the
whole table, from a phone or with OK or Back on the remote. The television gives each one
at least 0.7 seconds. The button of a phone goes with the event, whoever ends it, and the
phone takes no tap for a moment then: the thumb that was on its way would answer the
choice that comes up in its place. A computer or a phone with a board is not part of this:
it closes its own cards, and nobody closes them for it. Matches without a television send
nothing of it.

**A television that stays on.** `useWakeLock` keeps the screen on with the browser's wake
lock. A television's own browser may refuse it, and start its screen saver after a few
minutes without a press on the remote: LG only holds it back for a video that
[fills the whole screen](https://webostv.developer.lge.com/develop/guides/screensaver).
There, `client/screen-video.ts` plays a black one behind the game. LG draws it on a layer
of its own, under the page, so the page needs an opaque background over all of it.

These browsers also
[play one media at a time](https://webostv.developer.lge.com/faq). The music is therefore
joined to that picture in one player, and at most one video of the page ever has a file: a
piece that waits for its turn has none, the one that leaves gives its own up before the next
gets one, and a silent clip only stands in while no music is meant to play. How a piece is
kept playing there is in [ANIMATION.md](ANIMATION.md#sound). A television can accept the two
files and still fail to play them together: after two failures in a row the music plays
without a picture, and the screen may then sleep. One that has already played them for 20 s
gets six. The clips have one small image a second and, like their code, are only fetched on
a television.

After twenty minutes without any change at the table, both let the screen rest, on a
phone and a computer too: an OLED panel keeps the mark of a picture left there for hours.
LG promises nothing for a video covered by the page, and players report browsers whose
screen saver starts during a film. Only a real television proves that this works, with the
page in full screen: the browser's own bars leave the video less than the whole screen.

**A room opened by a television** has no player at first. The first person who joins
leads it, like the first arrival in a room everybody left. It expires two hours after it
opened if no match starts, like any other lobby.

## Coming back to a seat

A tab plays the seat in its own sessionStorage (`polytour-room-v1`), so several tabs of
one browser are several players. `client/net/saved-seats.ts` adds a list that outlives
the tab, in localStorage (`polytour-seats-v1`): for each seat the room code, the seat,
its token, the player's name and an end date, for eight seats at most. It only serves
the home screen, and the invitation page of the same room. They offer the last seat
played, and the player decides; nothing connects before that.

- **Kept** when the room welcomes a player into a seat, for seven days, as long as an
  unattended paused room. Each welcome, and closing the tab, starts the seven days
  again. Someone in the waiting list has no seat to keep. Quitting a running match also
  keeps the seat and starts the seven days again: the room holds that place until the
  leader gives it to someone else (`seatKept` in the answer to `POST /leave`).
- **Forgotten** when the player quits a lobby or a finished match, declines the offer
  (its cross), is removed or replaced by the leader, when the room expires, or when the
  end date passes. A tab that closes later only renews a seat still in the list, so it
  cannot bring a lost one back.
- **Offered** only when `GET /api/rooms/:roomCode` says that the room exists. A 404
  `room-not-found` forgets the seat; any other failure keeps it without offering it.
- **Also found by code.** Joining a room under the name of a seat this browser kept there,
  and that no tab has open, takes that seat back instead of asking for a new place. The
  room could be waiting for this very player to let newcomers in.
- **Never taken from another tab.** A tab in a room holds a [Web
  Lock](https://developer.mozilla.org/docs/Web/API/Web_Locks_API) for its seat, which the
  browser frees when the tab closes or crashes. The home screen passes over the seats
  whose lock is held, offers one as soon as its tab closes, and looks at the lock again
  when the player accepts. The lock is named after a hash of the token. Locks need a secure
  address (HTTPS or this computer): without them, no seat is written or offered.
- **Except on a phone or a tablet, in the room of the invitation.** Scanning a room's code again opens
  a tab in front of the one that plays there, asleep behind it. That seat is offered and
  found by name all the same, or the same person would sit down twice; both tabs are then
  connected as one device.
- **As it was.** The list also says that a phone was a controller: it is one again.
- **A television has no seat to keep.** Its address holds the room code, so one press shows
  the room again after a reload or a power cut. `client/net/saved-passes.ts` keeps the
  capability of the last room shown, sent along so that the room knows the same television
  again (`polytour-screen-v1`), and that of the last place in line, which a phone gives up when
  it takes its player's seat (`polytour-waiting-v1`).
- **From any device.** Quitting a running match on one device while another plays on keeps
  the seat on both.

## Public HTML and crawl routing

The Worker serves crawlable homepage HTML with a fixed production canonical URL,
social metadata, game structured data and content available before React starts.
Only `https://polytour.fun` advertises an indexable homepage and sitemap. Private
room/invitation HTML and nonproduction Worker responses carry HTTP noindex
directives. The asset handler serves existing static files; missing files and
unknown navigation paths receive a real 404. See [SEO.md](SEO.md) for the locale,
favicon, share-image and crawler policy.

## Browser diagnostics

Settings always offer a Debug tab, in the lobby and in a match, in production too.
Nothing is measured until somebody opens it. While it is open, the app measures the
full HTTP round trip to the same-origin static asset
`GET /connection-probe.txt`, without browser caching, every five seconds while
the browser page is visible and the browser is online. Only
one request can be pending; a five-second timeout releases it even if the
transport never settles after cancellation. Browser connectivity changes,
game reconnects and returning to a visible page immediately restart measurement,
discarding superseded responses. Commit-phase teardown removes timers and listeners
and aborts pending work. In development or with `?debug` in the address, an
`AMS · 42 ms` button beside the welcome credits or at
the bottom right of a match opens settings directly on Debug. That button and
the Debug tab share this stream; with it on screen, closing Debug or leaving a match
keeps the probe running. The probe validates its complete sentinel
body before accepting a sample, so an SPA fallback cannot look like a successful
measurement. The response's `Cf-Ray` suffix identifies the current Cloudflare
entry point, and its URL identifies the contacted hostname, including a branch
Preview. Its readable location and broad region
come from a bundled snapshot of the [official Cloudflare Status components
API](https://www.cloudflarestatus.com/api/v2/components.json), retrieved on
3 October 2026 (`shared/protocol/cloudflare-locations.ts`). Updating that snapshot means
joining POP components' `group_id` to the seven geographic region groups and
extracting the final three-letter code from each POP name. Product components
are excluded. The snapshot contains 341 POPs; new codes still display when unmapped.

Without `Cf-Ray`, loopback hosts show local execution. Missing POP metadata stays
unknown. Visitor
`cf.city`, `cf.country` and `cf.region` are never used as a server location.
The HTTP ping is separate from the WebSocket game latency, and this entry point
does not identify the game socket's entry point or the room's Durable Object location.
With `assets.run_worker_first` limited to `/api/*` and `/ws/*`, the probe is served
directly by Workers Static Assets without invoking Worker JavaScript or a Durable
Object. It remains a network request; static asset requests are free and unlimited
under this configuration. The existing `/api/health?debug=1` endpoint remains
available for on-demand operational checks and is not called by the browser ping.
See Cloudflare's [response headers](https://developers.cloudflare.com/fundamentals/reference/http-headers/#cf-ray),
[static asset billing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)
and [DO location](https://developers.cloudflare.com/durable-objects/reference/data-location/).

The same Debug view also measures the existing game WebSocket's round trip every
five seconds, after the server advertises the optional debug capability in
`welcome`. A fixed `setWebSocketAutoResponse` pair responds without waking
hibernating game JavaScript, touching SQLite or scheduling a DO alarm. A bounded
per-socket FIFO keeps expired attempts across menu/visibility changes so late
constant replies cannot produce a false fresh latency. Closing Debug stops the
room-diagnostic timers. At this cadence, 720 incoming messages per hour correspond to
36 DO compute-request equivalents per hour per active debugger under the
[20:1 WebSocket billing ratio](https://developers.cloudflare.com/durable-objects/platform/pricing/#compute-billing).
Outgoing messages are free; these pings add no Worker HTTP requests. They are not
entirely unmetered DO messages.

One authenticated `debug-info` message on open/reconnect obtains a routing snapshot
from WebSocket attachments: the current socket's public Worker endpoint/ingress,
and each connected seat's ingress POP. The diagnostic handler reads no game SQL
rows. Metadata requests can wake the DO; its constructor only checks for an
existing schema. They expose no IP addresses, seat capabilities, object identifiers
or database contents. This metadata is sent
only to the requesting room member. It is refreshed after reconnection or when an
initial measurement was interrupted, without continuous metadata polling.

The Debug view also lists the bank's account (paid to players, received from
players and the balance, which starts at 0). It comes from the public match
state the client already holds, so it adds no traffic. State version 2 added the
account; a version-1 save climbs with an empty account.

The route diagram joins those player entry points to one shared `GameRoom` with
its local SQLite database. A DO's exact execution POP and physical server hostname
have no documented runtime getters; their unhelpful placeholder rows are omitted
from the UI, along with the jurisdiction row.
`ctx.id.jurisdiction` is an enforced restriction, not the execution DC, and is null
for the current unrestricted rooms. `request.cf.colo` is ingress metadata and must
never be substituted for a DO's location. HTTP and WebSocket round trips are
shown separately; subtracting them would not reliably measure Worker-to-DO latency.

## System overview

```mermaid
flowchart LR
  subgraph Browser
    UI[React UI + R3F scene]
    NET[partysocket client]
  end

  subgraph Cloudflare
    W[Worker<br/>Hono router + static assets]
    MM[(Matchmaker DO<br/>one per queue)]
    GR[(GameRoom DO<br/>one per match<br/>SQLite + alarms)]
    D1[(D1<br/>users, matches, ratings)]
    R2[(R2<br/>replays, avatars)]
    AE[(Analytics Engine<br/>telemetry)]
  end

  UI -->|GET /, /assets/*| W
  UI -->|/api/*| W
  NET -->|WS /ws/room/:code| W --> GR
  NET -->|WS /ws/queue/:mode| W --> MM
  MM -->|assigns room code| GR
  W --> D1
  GR -->|match end: results| D1
  GR -->|match end: event log| R2
  GR --> AE
```

## Cloudflare products and why

| Product | Role in Polytour | Why this one |
| --- | --- | --- |
| **Workers + Static Assets** | Serves the SPA, `/api/*`, and WS upgrades. One deploy. | Static files use direct asset serving; app documents use the Worker for canonical and crawl headers. Missing paths return 404. |
| **Durable Objects (SQLite)** | `GameRoom` per match, `Matchmaker` per queue. | Exactly the "coordination atom" pattern: single-threaded, strongly consistent state + WebSockets in one place. |
| **DO WebSocket Hibernation** | All player connections. | Turn-based games are idle most of the time; hibernation keeps sockets open while the DO is evicted, so idle rooms cost almost nothing. |
| **DO Alarms** | Turn deadlines, disconnect grace, bot moves, room cleanup. | Durable timers that survive eviction; `setTimeout` would pin the DO in memory. |
| **D1** | Users, match history, ratings, cosmetics/inventory. | Relational queries across matches (leaderboards, profile history). |
| **R2** | Compressed match event logs (replays), user avatars, oversized assets. | Cheap blob storage, no egress fees. |
| **Analytics Engine** | Game telemetry: turn durations, abandon rate, money curves, win condition distribution. | High-cardinality events written straight from the DO; queryable with SQL for balancing. |
| **Turnstile** | Guest account creation and room creation. | Stops bot farms without CAPTCHAs for real users. |
| **Workers Rate Limiting binding** | `/api/*` and WS connect attempts. | Cheap abuse control at the edge. |

Not needed at launch: KV (no read-heavy global config yet), Queues (post-match work
fits in the DO's alarm), Workflows, Workers AI (bots are heuristic and run in the DO).
Add them only when a concrete requirement appears.

## Routing

`wrangler.jsonc` (routing excerpt; Analytics Engine remains planned):

```jsonc
{
  "$schema": "./node_modules/wrangler/config-schema.json",
  "name": "polytour",
  "main": "./src/worker/index.ts",
  "compatibility_date": "2026-09-30",
  "assets": {
    "binding": "ASSETS",
    "not_found_handling": "none",
    "run_worker_first": ["/", "/index.html", "/robots.txt", "/sitemap.xml", "/rooms/*", "/tv", "/api/*", "/ws/*"]
  },
  "durable_objects": {
    "bindings": [
      { "name": "GAME_ROOM", "class_name": "GameRoom" },
      { "name": "MATCHMAKER", "class_name": "Matchmaker" }
    ]
  },
  "migrations": [{ "tag": "v1", "new_sqlite_classes": ["GameRoom", "Matchmaker"] }],
  "d1_databases": [{ "binding": "DB", "database_name": "polytour", "database_id": "<id>" }],
  "r2_buckets": [{ "binding": "REPLAYS", "bucket_name": "polytour-replays" }],
  "analytics_engine_datasets": [{ "binding": "TELEMETRY", "dataset": "polytour_events" }],
  "observability": { "enabled": true, "logs": { "enabled": true, "invocation_logs": false } }
}
```

| Route | Handler |
| --- | --- |
| `http://` on a public address | Permanent redirect to the same address over HTTPS, before any other route |
| `GET /`, `/rooms/:roomCode` | Worker serves app HTML with canonical, crawl and security headers |
| `GET /tv` | The same app, on the short address to type on a television; kept out of search engines |
| `GET /robots.txt`, `/sitemap.xml` | Worker applies the production-origin crawl policy |
| `GET /index.html` | Permanent redirect to `/`, preserving the query |
| `GET /*` (existing static file) | Static assets (Worker not invoked); unknown paths return 404 |
| `POST /api/auth/guest` | Verify Turnstile, create guest user in D1, set signed session cookie |
| `GET /api/me` | Current user profile |
| `POST /api/rooms` | Create private room: generate a 6-char code, call `GAME_ROOM.getByName(code).init()`; on "already initialized", retry with a new code → returns the code. `{screen: true}` opens it from a television |
| `POST /api/rooms/:code/join`, `/screen`, `/link` | Take a place, show the room on a television, add a device to a place |
| `GET /api/leaderboard` | Top ratings from D1 (cache with Workers Cache) |
| `GET /api/matches/:id/replay` | Stream event log from R2 |
| `GET /ws/room/:code` | Check `Origin`, authenticate cookie → `env.GAME_ROOM.getByName(code).fetch(req)` |
| `GET /ws/queue/:mode` | Check `Origin`, authenticate → `env.MATCHMAKER.getByName(mode).fetch(req)` |

The Worker authenticates **before** forwarding a WS upgrade and passes the verified
`userId` to the DO in a header it sets itself (strip any incoming copy of that header first).
It also rejects upgrades whose `Origin` header is not one of our own origins (403);
browsers don't apply CORS to WebSockets, so this is the defense against cross-site
WebSocket hijacking on top of `SameSite=Lax`.

## GameRoom Durable Object

### Lifecycle

```mermaid
stateDiagram-v2
  [*] --> Lobby: init() from POST /api/rooms or the Matchmaker
  Lobby --> Playing: host starts (2–8 seats filled by players or host-added bots)
  Playing --> Playing: intents → engine → events
  Playing --> Finished: win condition or round limit
  Finished --> Archived: results → D1, log → R2
  Archived --> [*]: alarm deletes storage after grace period
```

Connecting never creates a room. A WebSocket upgrade for a code whose DO has not
been initialized (never created, or already cleaned up) is rejected, so guessing
codes can't create room tables. The constructor only checks whether the `meta`
table exists; schema creation is deferred solely to `init()`. Unknown lookups,
joins and upgrades write no room schema. Cleanup deletes storage without recreating
tables; later socket callbacks, alarms and lookups retain that empty state.
`init()` refuses to run twice, which also turns a room-code collision into a retry
with a fresh code.

### Storage (DO SQLite)

```sql
CREATE TABLE IF NOT EXISTS meta    (k TEXT PRIMARY KEY, v TEXT NOT NULL);         -- phase, roomCode, createdAt, config
CREATE TABLE IF NOT EXISTS seats   (seat INTEGER PRIMARY KEY, user_id TEXT, is_bot INTEGER);
CREATE TABLE IF NOT EXISTS state   (id INTEGER PRIMARY KEY CHECK (id = 1), seq INTEGER NOT NULL, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS events  (seq INTEGER PRIMARY KEY, json TEXT NOT NULL, proof TEXT); -- append-only log
CREATE TABLE IF NOT EXISTS commands (seat INTEGER, id TEXT, PRIMARY KEY(seat, id)) WITHOUT ROWID;           -- room operations
CREATE TABLE IF NOT EXISTS timers  (kind TEXT PRIMARY KEY, fire_at INTEGER NOT NULL) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS members (id TEXT PRIMARY KEY, name TEXT, token_hash TEXT, approved INTEGER, joined_at INTEGER) WITHOUT ROWID; -- waiting
CREATE TABLE IF NOT EXISTS screens (id TEXT PRIMARY KEY, token_hash TEXT, joined_at INTEGER) WITHOUT ROWID;               -- televisions
CREATE TABLE IF NOT EXISTS devices (id TEXT PRIMARY KEY, seat INTEGER, token_hash TEXT, joined_at INTEGER) WITHOUT ROWID; -- added by a player
CREATE TABLE IF NOT EXISTS links   (seat INTEGER PRIMARY KEY, key_hash TEXT, expires_at INTEGER, device TEXT);           -- code to add one
```

- `state` holds the full engine state (including PRNG state) as of `seq`.
- `events` is the append-only log. It powers reconnect catch-up and replays. Each row
  written is billed, so one row holds the whole batch of an action:
  `{"command":"<seat>:<id>","events":[...]}` under the sequence of its last event, with
  the dice receipt of the batch in `proof`. `command` is the intent that caused it, if
  any: `commandUsed()` looks for an id there, in the last sixteen rows.
  A match begun before that also holds rows of one bare event each. Read rows through
  `readEvents()` in `GameRoom.ts`, which gives every event its own sequence; a future
  replay export has to do the same.
- `commands` keeps the ids of room operations, which have no `atSeq`, of an accepted
  intent without events, and of a roll that waits for its dice. An intent saved by an
  earlier build is there too. A build from before December 2026 looks for ids only here:
  after a rollback, `atSeq` alone refuses an intent that comes twice.
- Going back to the lobby drops `events` and `commands` and creates them again in the
  same transaction: a `DELETE` is billed for each row it removes, a whole match here.
- A table with a text key and a rowid keeps an index beside its rows, and an insertion
  is billed for both. `WITHOUT ROWID` stores one row; rooms created before December
  2026 keep the tables they have. `meta` needs its rowid, the order of departures.
- Presence is **not** stored: a seat is online iff `ctx.getWebSockets("seat:<n>")`
  returns an open socket. A persisted `connected` flag would go stale whenever the
  runtime drops sockets without a close handler running (e.g. a deploy restart).
- `timers` works around "one alarm per DO": after any change, `scheduleAlarm()` sees to
  it that the alarm rings at `MIN(fire_at)` or before. Moving it is billed as a written
  row, so an alarm that is early stays, unless it rings within a second. The `alarm()`
  handler processes every due timer, none if it came early, then sets the alarm to
  `MIN(fire_at)`. No code may take an alarm as proof that something is due.

### Handling an intent

```mermaid
sequenceDiagram
  participant C as Client (seat 2)
  participant DO as GameRoom DO
  participant E as shared/engine
  participant S as DO SQLite
  participant All as All sockets

  C->>DO: {type:"intent", id, atSeq, action:{type:"roll"}}
  DO->>DO: Zod-parse, check synced + seat from ws attachment
  alt atSeq ≠ current seq
    DO-->>C: {type:"reject", id, reason:"stale"}
  else current
    DO->>E: applyAction(state, seat, action, EngineContext with fresh Chance entropy)
    alt illegal
      E-->>DO: error
      DO-->>C: {type:"reject", id, reason}
    else legal
      E-->>DO: { state', events[] }
      DO->>S: UPDATE state, INSERT one row of events, UPSERT decision timer = state'.pending.deadline (no await between)
      DO->>DO: setAlarm(min fire_at), unless it rings before
      DO-->>C: {type:"ack", id}
      DO-->>All: {type:"events", fromSeq, toSeq, events}
    end
  end
```

Per-player redaction: events are broadcast identically to everyone *unless* an
event carries private data (none planned in v1 - card draws are public). If hidden
info is added later, redact per socket using the seat in the attachment.

### Timers and disconnects

| Timer | Fires | Effect |
| --- | --- | --- |
| `pause-vote` | `state.pause.deadline` during voting | Clear an expired vote; gameplay continues. Deferred during a pending dice commitment. |
| `match-end` | `state.matchDeadline` | Finish an active unpaused match. |
| `decision` | `state.pending.deadline` (computed by the engine) | `applyTimeout` applies the rule-defined default for a human seat (auto-roll, decline purchase, auto-sell cheapest to cover debt). A connected device that lets two or more in a row run out, over at least 60 s, without a sign of life counts as absent. |
| `grace:<seat>` | 60 s after socket close, or after the room finds a human seat without a socket | A bot uses the match's frozen default for the human's seat until the player reconnects or the leader gives the place away. With nobody left the match is paused already, and the place counts as absent. After the match only the leader's seat gets a grace, so somebody can open the next lobby. |
| `bot` | `botDecisionAt`: once the events that opened the decision have played at 1×, plus 0.7 s (roll) or 1.4 s (choice); 0.9 s after a wake-up. Sooner when somebody skips the card before it and every connected device is a television or a phone in front of it: what is left of those events from then on, plus the same pause. | Bot picks an action via `botAction`; bot seats never hit the `decision` timeout. |
| `cleanup` | 10 min after `Finished` | `deleteAll()` storage. |
| `abandoned` | 7 days after the last player left a paused match, one without a time limit, or one with more than 7 days to go | `deleteAll()` storage. The timer goes as soon as a player connects. |

During an accepted pause, only disconnect grace and existing cleanup work remain
scheduled. Starting a pause after an already expired decision applies that decision's
usual automatic default and rejects the now stale request. Starting a pause after
match expiry is refused. All pause actions retain device/local-seat authorization
and duplicate-command protection, while bypassing turn-only choices. Play goes on
while people vote, so a request and its votes may name an older sequence; resuming
keeps the usual check.

The DO never computes deadlines itself: the engine sets
`deadline = now + decisionSeconds + animationBudget(events)` and puts it in the
events and in `state.pending`, so the countdown clients see and the alarm always
agree. `animationBudget` and the per-event animation durations live together in
`shared/board/timing.ts`: the budget is each event's 1× animation duration plus a
fixed slack (e.g. 20%), so a slow animation never eats a player's decision time and
the server and the client Director can't drift apart.

### Reconnect

The client keeps `lastSeq`. On connect it sends `{type:"sync", lastSeq}`. The DO
always answers with `welcome` first (protocol version, seat, current `seq`), then:
- If `lastSeq` is within the last 500 events → `welcome.snapshot = null`, followed by
  the events after it: the rows `WHERE seq > lastSeq`, without the first events of a
  batch that the client already has.
- Otherwise → `welcome` carries a full snapshot; the client snaps `viewState` to it
  (no animation).

### Deploys and games in progress

Every deploy restarts every Durable Object and drops all WebSockets; no Cloudflare
setting prevents it. A deploy must cost players a 1–2 s "reconnecting…", never the
game:

- Nothing lives only in memory: state, event log, and timers are in SQLite (persist
  first, then broadcast), and the alarm survives the restart.
- Clients reconnect on their own and resync through `welcome` + `lastSeq`; a
  protocol mismatch reloads the page ([PROTOCOL.md → Versioning](PROTOCOL.md#versioning)).
- The 60 s `grace:<seat>` timer is far longer than a deploy reconnect, so a deploy
  never hands a seat to a bot. A restart can drop sockets without `webSocketClose`,
  so at each connection and at the start of every alarm the room starts
  the grace of every human seat that has no socket, no grace and no takeover yet, and
  pauses the match when no player is there.
- **New code must load games saved by the previous version.** `meta` stores a
  `stateVersion`; on load the DO climbs the ladder in `worker/state-migrations.ts`
  one version at a time before handing the state to the engine, then persists the
  result. Never ship a state shape change without appending its step and a test
  that loads the previous shape. A save the ladder cannot reach is refused as
  `incompatible-saved-match` rather than played under a shape the engine does not
  understand; that includes a save written by a newer build, which is what a
  rollback meets.
- **Rule and balance changes never rewrite a match in progress.** (One exception,
  decided for 0.9.0 while no match was running: a saved "Bots can build" choice is
  read and ignored, since bots always build now.) Metadata records
  `rulesVersion`; public config freezes the board and economy selectors. New rooms
  use version 17 with eight places, country-grouped tiles, reference economy, staged hotels, full
  nominal sale refunds, `worldTourRule: "free-and-own"`, `resortFestivals: false`,
  `fourResortRent: true`, `buildAfterBuyout: true`, `chanceRule: "reworked"`,
  `sellBeyondDebt: true`, `debtLimitedToAssets: true`, `startLandingBonus: true`, `startExtraRoll: true`,
  `powerCutLaps: 1`, `shieldRule: "laps"`, `unusableCardPay: true`,
  `turnOrderRule: "clockwise"` and `festivalDistribution: "spread"`. The server chooses a random starter, then cycles
  seats clockwise around the screen (`TABLE_ORDER`), skipping empty and
  bankrupt places. Places 0 to 3 keep their colours, corners and relative order, so
  version-14 and older rooms look and play as before: they never offer places 4 to 7. Saved version-10 and older lobbies use `turnOrderRule: "shuffled"`;
  running matches keep their persisted `startingTurnOrder` without a migration.
  Version-11 and older lobbies use `festivalDistribution: "random"`; an absent
  marker on an older active save retains its recorded festival tiles. New rooms
  use the spread selector, with a repeated-country chance of one percentage point
  per festival when distinct countries can accommodate the configured count.
  No existing match is redrawn on reconnect or eviction. Rooms through version 12
  omit or freeze `startLandingBonus: false` and keep a flat salary.
  Version-13 and older rooms omit or freeze `sellBeyondDebt: false`: their forced
  sale closes as soon as the debt clears, while version-14 rooms leave it open
  until the seller declines. Rooms through version 14 omit or freeze
  `startExtraRoll: false` and `powerCutLaps: 3`: a stop on Start ends the turn and
  a Power Cut lasts three laps of the owner. A cut already on a saved property keeps
  its recorded `powerCutUntilLap`. A version-15 save must carry both markers.
  Rooms through version 15 omit or freeze `debtLimitedToAssets: false`: the bank adds
  what a bankrupt player could not pay another one. A version-16 save must carry it.
  Rooms through version 16 omit or freeze `shieldRule: "one-attack"` and
  `unusableCardPay: false`: a Shield (`shielded: true`) absorbs one attack card and never
  a buyout. A version-17 save must carry both markers, and its Shield is the owner's lap
  count that ends it (`shieldUntilLap`).
  `hotelsAllowed` is a room setting, not a marker: a saved room or match without it
  keeps Hotels.
  The optional `pawn` seat column (a cosmetic figurine) is added when a lobby changes
  or starts, never on lookup; without it each place keeps its default figurine.
  `savedPawn()` reads the six figurines that are gone as the piece that replaces each:
  one for one, so nobody at a table ends up with somebody else's. Nothing is rewritten.
  Saves without the Chance marker keep the original deck. Version-4/5/6 rooms retain
  their resort festivals and rent; an absent festival marker on those saved matches
  follows the original economy. A version-4/5 save without the World Tour selector
  keeps World Tour on free properties first, and a save without the two version-8
  markers pays four resorts like three and offers no build after a buyout. A version-2/3
  save without the newer selectors uses
  its original legacy board and prototype economy. Version-2 lobbies start with
  lap-only hotels, while version-3 lobbies retain staged hotels; both keep their
  original 50% refunds and unrestricted travel. Board selection reaches the engine,
  economy helpers, client labels, textures, town plots and tile inspection, so an
  old tile index never becomes a different property after deployment.
- Televisions and added devices (protocol version 15) belong to the room, not to the
  match: no state migration, no rules version. A room saved before them gains its three
  tables when it wakes, so a match that was running can be shown on a television, and
  played from a phone, right after the deploy. Attachments saved by the previous version
  have no `screen`, `device` or `tv` and mean a player's only device.
- A protocol bump forces old browser clients to reload before they interpret new
  places, state or events (see [PROTOCOL.md](PROTOCOL.md)). Internal rule markers are server-owned and cannot
  be submitted as room settings. The state migration ladder checks older shapes
  before engine access; no Durable Object class migration is introduced.
- Fresh live Chance selection preserves the saved remaining deck, discard and held
  cards. It needs no state schema or rules-version change; legacy drand dice keep
  their original commitments and source.
- A DO class lifecycle change (new, renamed, or deleted class in `migrations`) cannot
  be rolled back or deployed gradually: ship it on its own.

## Matchmaker Durable Object

The implemented class counts the rooms of one internet connection, one instance per
connection, as described above. Queue matchmaking remains planned:

One instance per queue, e.g. `getByName("quick-4p")`. Holds hibernatable sockets of
waiting players, groups them by rating band (widening over time via a timer), then:
1. Generates a room code, calls `env.GAME_ROOM.getByName(code).init(seats, config)` over RPC
   (retrying with a new code if that room is already initialized).
2. Sends each waiting socket `{type:"matched", roomCode}` and closes it.

If a single queue ever becomes a bottleneck, shard by region or rating band
(`quick-4p:eu`, `quick-4p:na`). Pass a `locationHint` when creating rooms for a
regional queue so the DO lives near its players.

## Auth

- **v1: guest-first.** `POST /api/auth/guest` (Turnstile-protected) creates a user
  row and sets an `HttpOnly; Secure; SameSite=Lax` cookie holding a signed session
  token (HMAC via Web Crypto, secret from `wrangler secret`). No passwords stored.
- **v2: account linking.** OAuth (Google, Discord, Apple) to upgrade a guest to a
  permanent account (Better Auth with the D1 adapter, or Arctic for bare OAuth).
- WebSocket auth rides on the same cookie (sent on the upgrade request, same origin).

## D1 schema (initial)

```sql
users         (id TEXT PK, display_name TEXT, avatar TEXT, created_at INTEGER, is_guest INTEGER)
matches       (id TEXT PK, room_code TEXT, mode TEXT, started_at INTEGER, ended_at INTEGER,
               win_condition TEXT, rounds INTEGER, replay_key TEXT)
match_players (match_id TEXT, user_id TEXT, seat INTEGER, placement INTEGER,
               final_net_worth INTEGER, rating_delta INTEGER, PRIMARY KEY (match_id, seat))
ratings       (user_id TEXT, mode TEXT, rating INTEGER, games INTEGER, PRIMARY KEY (user_id, mode))
```

Managed with Drizzle schema + `wrangler d1 migrations`. Leaderboard queries are
cached for 60 s with Workers Cache.

## Security & abuse checklist

- Validate every inbound message with Zod; drop sockets that send malformed frames repeatedly.
- Check `Origin` on every WebSocket upgrade; reject upgrades to uninitialized rooms.
- Cap message size (e.g. 4 KB) and rate (e.g. 20 msgs/s per socket) in the DO. Room operations that write have a stored allowance per device and per room; see [PROTOCOL.md](PROTOCOL.md).
- Chat: length limit, rate limit, profanity filter, per-player mute. Emotes preferred over free text for quick-match.
- Room codes: 6 chars from an unambiguous alphabet (no 0/O/1/I), ~1B combinations; joining and looking up are rate-limited per code and per location.
- Never expose the PRNG seed, other players' session tokens, or internal user ids beyond what the UI needs.
  `toPublic` removes the private fields; `hostile-client.test.ts` lists the public ones, so a new
  field of the state fails that test until someone decides who may see it.
- Bind every value in SQL (`?`); never build a statement from a message. Names are the only free
  text: `NameSchema` keeps them short and on one line, and React renders them as text. Never use
  `innerHTML` or `dangerouslySetInnerHTML`.
- Every page carries the policy of [security.ts](../src/worker/security.ts): only the game's own
  scripts run, it calls no other site and no site can frame it. A font, sound or service from another
  address needs its directive there. Development allows Vite's inline scripts, so check such a change
  with `e2e/security.spec.ts`, which plays a match on the production build. The policy has a nonce
  because Cloudflare adds an inline bot check to the public site and copies the nonce onto it.
  Schemas used by the page import `z` from `shared/protocol/zod.ts`, which keeps Zod from compiling
  code the policy refuses. Static files get their headers from `public/_headers`.
- Public addresses answer over HTTPS only: the Worker redirects `http://`, and browsers remember it
  for 180 days on `polytour.fun` (HSTS). Over plain HTTP, a seat token could be read on a shared network.
- A seat token is on the player's disk for seven days at most, so that they can come back to their
  seat. It opens that one seat in that one room, and only the game's own scripts can read it. Whoever
  uses the same browser can take the seat back too: declining the offer on the home screen removes
  it, and so does quitting a lobby or a finished match, but not a running one. Never
  log the list, send it anywhere or show it; the token only goes to its own room.
- Keep `invocation_logs` off in `wrangler.jsonc`. Those logs hold the request headers, and Cloudflare
  does not mask `Sec-WebSocket-Protocol`, which carries the seat token. `console.error` and
  uncaught errors are not affected by that setting.

### What a private room does not prevent

Everybody in a room was given its code, so these are choices, not checks to add in the engine:

- The leader can end a match at any time, and give the place of a bot or of a player who is gone to
  someone else, or to themselves on a shared screen.
- One person can hold several places from several windows, and friends can help each other.
- Whoever scans the code a player shows to add a device plays that player's seat. It serves
  one device, for ten minutes, and `unlink-devices` disconnects whoever used it.
- Anybody with the room code can show an unlocked room on a screen. Its people are told how
  many there are; the leader can close each one, and lock the room.
- Whoever waits for a place sees the match and the names, even in a locked room. All of it is public
  to the players too, so watching gives no hidden information.

Ranked games and matchmaking (Phase 4) must answer the first two before results count.

## Environments and deploys

One production Worker, `polytour` (D1 `polytour`, R2 `polytour-replays`), served on
`*.workers.dev`. Workers Builds deploys it on every push to `main`. Pushes that only
touch docs or Markdown are excluded (watch-path excludes `docs/*` and `*.md`), since
every deploy restarts the running games (see
[Deploys and games in progress](#deploys-and-games-in-progress)). Build: `pnpm run build`,
deploy: `npx wrangler deploy`, build caching on; configured under the Worker's
**Settings → Build** in the dashboard.

Every other branch gets a **Worker Preview**: Workers Builds runs `pnpm run build` then
`npx wrangler preview`, which creates or updates a Preview named after the branch with
its own public URL. Previews do not inherit production bindings; they use the
`previews` block in `wrangler.jsonc`:

- Each Preview gets its own Durable Object namespaces and storage, so a branch never
  touches production games. State persists across pushes to the same branch and is
  deleted with the Preview.
- D1 and R2 are **not bound** in Previews yet (`env.DB` / `env.REPLAYS` are undefined
  there). Before code on a branch reads them, create preview-only resources and bind
  them under `previews` (ROADMAP Phase 4). Never point a Preview at production data.
- Preview URLs are public; protect them with Cloudflare Access if that ever matters.

- The Worker lives in the Rusutsu Studios account, pinned by `account_id` in
  `wrangler.jsonc` so no command can reach another account. Locally, create a
  Wrangler auth profile and bind it to the repo directory
  (`wrangler auth create polytour`, then `wrangler auth activate polytour <repo>`),
  which leaves other Cloudflare logins untouched.
- Workers Builds and CI take pnpm from `packageManager` in `package.json` and Node
  from `.node-version`. Bump them there, not in the dashboard or the workflow.
- There is no shared staging environment: Worker Previews cover per-branch testing. If
  one is ever added as an `env.staging` block, remember that with the Cloudflare Vite
  plugin the environment is chosen at **build** time (`CLOUDFLARE_ENV=staging`), not
  with `wrangler deploy --env`.

## Cost model (rough)

A match is ~20 minutes, 4 sockets, a few hundred messages. A television and each added
device are one more socket, which receives what the others do and hardly sends anything.
In front of phones a television sends one small message for each roll and each card, and
a player one for each card they pass on.
With hibernation the DO
is billed for active wall-clock time handling messages and alarms, not the whole 20
minutes. Static assets are free. Check current pricing at
https://developers.cloudflare.com/durable-objects/platform/pricing/ before launch and
run a load test (`tools/sim` can drive fake clients) to measure real cost per match.
