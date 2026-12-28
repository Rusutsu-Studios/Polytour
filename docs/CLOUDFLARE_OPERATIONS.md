# Prototype Durable Object operations

## Incident - 1 October 2026

The branch Preview's GameRoom logs at 07:19:30 UTC+2 explicitly report
`Exceeded allowed rows written in Durable Objects free tier.` The user-facing
`Unexpected token 'I'` was the client trying to parse the resulting plain-text
`Internal Server Error` as a successful room response.

The screenshot's 9.21k requests, 230 errors and 143.58k SQLite rows written cover
the billing period, not a single day. Those totals alone do not prove a daily
quota breach; the actual error log confirms the write-limit failure.

Prior live browser tests created rooms which could continue running server bots
after their browsers closed: human disconnect grace turned them into bot matches
with a move every 900 ms until the two-hour match deadline. Repeated timer refreshes
also deleted/replaced unchanged rows and reset alarms. This contributed unnecessary
work after tests had ended. CI browser tests use local Workers and do not consume
the Cloudflare account's remote Durable Object quota.

## Corrected lifecycle

- Bot moves, decision timers and randomness retries stop when no OPEN player socket
  remains. A socket in CLOSING state does not keep the game running.
- Disconnect grace runs once per disconnected seat. When the last player goes, the room
  stores one pause at once and sleeps, apart from those graces, until a player returns or
  its seven days are over, without a bot catch-up.
- Lobby departure still broadcasts presence without adding move/grace alarms.
  Starting a match grants offline human seats 60 seconds of reconnect grace,
  so a guest who left before the start does not remain an unattended human forever.
- Reconnect resumes the authoritative state and pending work. Decision and match
  deadlines only move by the time the match was paused because nobody was there. Legacy
  randomness commitments are retained.
- Timer upserts change rows only when their deadline changes. The platform alarm is
  moved only when it would ring after the first timer, or for nothing within a second.
  One that is early stays, finds nothing due and is set to the first timer then. It is
  deleted when no timer is left. Secure dice resolve in the request without
  an additional immediate alarm: the roll, its proof and its command are stored once and
  sent in one message. A pending commitment and its five-second retry are stored only
  when such a roll fails, and for saved drand rooms.
- Ping/pong clock synchronization performs no SQL operations. A client that plays music
  sends five pings when it enters a room, then five more at most every five minutes and
  only just after a message of the room: they never wake a Durable Object that sleeps.
- A phone without a board plays music too, and pings like the others. The television in
  front of it says at most about once for each piece where its music is, which is around
  20 messages an hour, and nothing without a phone. That one can wake a Durable Object, but
  writes no row and sets no alarm; the room keeps it in the attachment of the socket.
- Cleanup closes sockets and deletes room data. Later close callbacks do not write
  orphan grace timers, and subsequent fetch/join returns JSON404. The constructor
  checks for an existing schema; only `init()` creates it. Unknown lookups and
  cleanup callbacks do not create or recreate tables.
- HTTP failures are validated by the client; storage-limit failures get an explicit
  message. Repeated failed upgrades cannot reconnect indefinitely. Duplicate room
  submissions and unconfirmed commands are suppressed before React renders.

Focused local tests measure one unchanged timer refresh with
`SqlStorageCursor.rowsWritten`: the previous DELETE/REPLACE sequence writes five
rows, while the corrected refresh writes zero. This is a measured operation,
not a claim of zero writes per game. State, event history, proof receipts and actual
timer changes still require durable writes.

## Rows written by a match - December 2026

Each row written is billed, and the Free plan stops at 100,000 a day. A deleted row and
a `setAlarm()` count too, and so does the index of a text key in a table with a rowid.
Whole matches played by the real `GameRoom` in local workerd, with the same dice and the
same timings before and after, `SqlStorageCursor.rowsWritten` and `setAlarm()` added up:

| Match | Rows before | Rows after | Messages sent before | after |
| --- | ---: | ---: | ---: | ---: |
| 4 people, 87 minutes | 9,928 | 2,065 | 6,722 | 3,402 |
| 1 person and 3 bots, 57 minutes | 7,718 | 2,345 | 1,384 | 730 |
| 2 people and 2 bots, 29 minutes | 3,954 | 1,181 | 1,338 | 726 |
| 6 people and 2 bots, 62 minutes | 7,300 | 1,906 | 7,116 | 3,624 |

The events and the final states are the same. An answer now writes three rows: the
state, the events with their command and dice receipt, and the next timer. One that hands
the turn to a bot also deletes the timer of the person, and sets the alarm for the bot. A
bot's move writes five: it deletes the timer that rang and sets the alarm.

People answer long before their deadline, so their alarm would move at each answer. It
stays instead, and rings early now and then: in the match of 4 people it is set 172 times
instead of 606, and rings 146 times instead of 16. An alarm that rings is one request,
which costs less than a written row, and on the Free plan the rows run out first. When
everybody takes nearly all their time, there is one such ring per choice and no row less.
There are never two in a row without a change between them, since each sets the alarm to
the first timer.

When the only player reloads the page, the match pauses and goes on: 12 rows, and the
alarm changes up to three times. A reload while somebody else is connected writes two
rows. After five reloads in a row without a move in between, the match stays paused and
each further one writes only its timers, 4 rows.

`test/worker-alarm.test.ts` holds the rows of each step to these numbers. To stay there:

- Store a change once, with everything it means. Do not write what the same request
  erases, such as the commitment of a roll that waits for nothing.
- Add to a row that is written anyway before adding a row, and a row before a table.
- Leave an alarm that comes early where it is. Nothing may happen when it rings.
- Empty a large table with `DROP` and `CREATE` in one transaction. The cursor counts no
  row for a `DROP TABLE`; Cloudflare's pricing page does not mention that case.
- Tables with a text key are `WITHOUT ROWID`, except `meta`. A room created before
  keeps its tables, and writes 1% to 16% more rows until it ends, most with bots.

## Room allocation controls

No limit is shared by all players. `POST /api/rooms` applies three server-owned gates,
in this order, before room allocation:

| Gate | Scope and budget |
| --- | --- |
| `ROOM_CREATION_SOURCE_RATE_LIMIT`, key of the internet connection | 120 requests per 60 seconds per Cloudflare location, before anything others share |
| `ROOM_CREATION_RATE_LIMIT`, fixed key `room-creation` | 1,200 requests per 60 seconds per Cloudflare location, before body reads or durable storage |
| Matchmaker named after the internet connection | 100 rooms at once, then one more a minute; one record and one alarm |

A connection is an IPv4 address or an IPv6 /64 network, from `CF-Connecting-IP`.
Everyone at a LAN party shares it: 100 rooms seat 800 players, and playing again in a
room creates none. Somebody who never stops creates at most 1,540 rooms on the first
day, then 1,440 a day. `ROOM_CREATION_LIMIT` in `src/worker/room-admission.ts` sets
both numbers. Cookies and other headers grant no extra budget.

The keys are SHA-256 digests: no address is stored or logged. A digest of an IPv4
address can still be guessed by trying them all, so treat these names as personal
data. The Matchmaker deletes its record when the allowance is whole again, 100 minutes
after the last room at the latest. A refusal writes nothing.

The location gate is a flood guard, to keep far above real traffic: raise it in
`wrangler.jsonc` if real players ever come near it. The Origin check comes first, so
only the game's own pages and tools without an Origin header are counted. The
connection gates count nothing on the computer that serves the game (development and
browser tests). Production and Preview use separate edge namespaces and Durable Object
storage.

These gates apply only to creation attempts. Denials return JSON 429 with `Retry-After`
and `Cache-Control: no-store` (60 seconds at the edge, the time until one more room in
the Matchmaker). A gate failure returns JSON 503 without allocating.

Until December 2026 one Matchmaker named `room-admission` held a budget for the whole
game (burst 60, one per second, 1,000 per UTC day). Creation no longer reads it.

`POST /api/rooms/:code/join`, `/screen` and `/link`, and `GET /api/rooms/:code`, pass two
other edge limits before the body is read or the room is reached:

| Gate | Scope and budget |
| --- | --- |
| `ROOM_ENTRY_RATE_LIMIT`, keyed by the validated room code | 120 requests per 60 seconds for one room at one Cloudflare location |
| `ROOM_SEARCH_RATE_LIMIT`, fixed key `room-search` | 6,000 requests per 60 seconds for all rooms at one Cloudflare location |

They are two bindings because a binding has one limit for all its keys. Neither uses
an IP, cookie or header. Denials return JSON 429 with `Retry-After: 60` and `no-store`.
When the limiter itself fails, the request goes on and the Worker logs
`Room entry limiter failed`: friends can still join. WebSocket connections and
departures are never counted here, so a busy location does not cut anyone's match.
Raise the location limit in `wrangler.jsonc` if real traffic comes near it.

All health routes answer in the Worker without a Durable Object lookup. Unknown
room lookups may wake a GameRoom, but its constructor only checks for existing
tables: `init()` alone creates the schema. Cleanup uses `deleteAll()` and leaves
tables absent through later callbacks, alarms and lookups.

These controls stop one abusive connection. They do not bound what many connections do
together, all Worker requests, existing-game writes or account-wide usage, and they do
not guarantee DDoS resistance. The
[Cloudflare edge counters](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/#locality)
are location-local and eventually consistent; they are not global quota accounting.

The account's plan is what is left to stop new rooms. On Free, the daily allowances
below still apply. On Workers Paid, usage beyond the included amounts is billed: an
owner can set an email alert, which stops nothing, or a spending limit, which pauses
every match once reached, in the dashboard under **Billing** > **Spend Management**
([documentation](https://developers.cloudflare.com/billing/manage/spend-management/)).

## Static files

Files served without the Worker are free and unlimited, so how long a browser keeps them
changes no bill: it spares the player the wait. `public/_headers` sets it:

| Files | `Cache-Control` |
| --- | --- |
| `/assets/*`, named after their content by the build | `public, max-age=31536000, immutable` |
| `/assets/audio/*` and `/assets/pawns/*`, copied from `public/` | `public, max-age=0, must-revalidate` |
| Every other static file | Cloudflare's own value, the same as the line above |

A file added under `public/assets` keeps its name when it changes, so it needs a rule like
the one of the sounds. Without it a browser would keep the old file for a year, and no
deploy could correct that. `pnpm check:bundle` compares the build with `public/` and fails
on such a file.

A file that a deploy removed answers 404 without that header, and pages come from the
Worker, which never sends it: neither can stay in a browser. A rollback is safe, as a name
always means the same content.

Do not turn on Workers Cache (`cache.enabled`) for these files: Cloudflare then bills
static requests that are free today.

## Free-tier budget and recovery

Cloudflare's [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)
lists 100,000 requests/day, 13,000 GB-s/day, 5 million SQLite rows read/day and
100,000 SQLite rows written/day for Free. Deletes and alarm changes also count
toward writes. Free daily allowances reset at 00:00 UTC (02:00 in Zurich on
1 October 2026). A deploy does not replenish consumed quota; Preview namespaces
are isolated storage, but share the account's allowance.

Do complete matches and repeated browser regressions against localhost first.
Remote Preview verification should be a single bounded smoke check with explicitly
closed clients, not repeated complete matches or a load test. Never change the
account's billing plan or delete unrelated/player rooms as incident recovery.
