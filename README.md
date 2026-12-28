# Polytour

<p align="center">
  <a href="https://polytour.fun">
    <img width="2556" height="1299" alt="Polytour" src="https://github.com/user-attachments/assets/ac73fe25-975e-4bc9-a5bb-3046ac07e04c" />
  </a>
</p>

<p align="center">
  <a href="https://polytour.fun">
    <img src="https://img.shields.io/badge/🎮_PLAY_NOW-polytour.fun-brightgreen?style=for-the-badge" alt="Play Polytour">
  </a>
</p>

<p align="center">
  <sub><i>Screenshot might not be up to date.</i></sub>
</p>

A multiplayer property-strategy board game that runs in the browser of a PC, a phone or a
television. Two to eight players travel from
French cities to Tokyo, buy land, build, pay rent and compete for monopolies on an
original Three.js toy board. Cloudflare Workers and one SQLite Durable Object per
room own the rules, persistence and WebSockets.

**Status:** first playable prototype. Play opens a private lobby of eight places with
only you in it. Add server bots one by one, or a player sitting next to you on the same
PC, in any open place; friends who enter the room code take an open place, or a bot's
once the room is full. The room's creator leads it: they add or remove bots, start the
match, can lock the room so newcomers wait for approval, bring everyone back to the
lobby for another game, and pass the leader role on. A friend who arrives during a match
picks the bot, or the player who is gone, they want to replace; the leader accepts, or
seats someone beside them on the same PC. Everyone chooses a pawn in the lobby. A match starts with two to eight
players. The default preset is 2 M starting cash, 400 k per lap, three festivals,
line/triple monopoly wins and a two-hour maximum. Room settings can be adjusted before
starting.

The game is in French, English, German, Spanish and Italian: choose in the settings, at
home or during a match. Language changes update cards, decisions, board labels and tools while
preserving the current room. Three quick sliders sit beside the welcome board;
the lobby's full settings dialog covers every rule and supports precise values. See [LANGUAGES.md](docs/LANGUAGES.md).

In newly created rooms, the first purchase is limited to land and three houses.
Return to your own three-house city after a completed lap to build its hotel.
The direct-hotel custom option is an explicit exception, and another option plays
without Hotels at all. Existing rooms preserve
their earlier construction rule; create a fresh room to try the new progression.

The current visual target is a viewport-filling isometric board with compact
player HUDs at its corners (two per corner from five players on), a contextual action
area and discreet menus. Play with a mouse and keyboard on a PC, where the minimum target is 1280×720 and the main review
sizes are 1440×900 and 1920×1080. Journal, dice information, instructions and tile details
open on demand. Phones and televisions are supported too, with their own layouts.

Each roll uses fresh server `crypto.getRandomValues` on Cloudflare, with uniform
rejection sampling and no external beacon wait. Clients cannot choose the dice;
there are no paid gameplay advantages. New-room settings no longer offer drand.
Saved drand rooms retain their committed-round verification and proof export.

## Ways to play

Everybody plays in the same room and needs only a browser. These mix freely in one match,
and anybody can change their mind while it runs.

| You have | How it works |
| --- | --- |
| A PC | The whole game with a mouse and keyboard. Players beside you can share it. |
| A phone | The whole game, with your fingers. |
| A television with a browser, and phones | Open `polytour.fun/tv` on the television. It shows the board and a QR code; whoever scans it plays from their phone. |
| A PC plugged into a television, and your phone | Show the table on the PC, scan your own code with your phone and answer from there. If the phone goes, the PC takes your answers again. |
| Friends at home and friends elsewhere | Those at home play around the television, the others join with the room code on their PC or phone. |
| Players who share your PC and have a phone | Each scans their own code and goes on with the same money and cities on their phone. |

A room shows on four screens at most, and a player can use four devices at once.

One button, "Mode TV", holds all of it on every device: what this screen shows (the board,
a controller or the television), a code for one more phone and the address for one more
television. It is at the top of the home screen, of the room and of the match.

"Streamer" is for a screen that is filmed. The room code and its QR codes show only while
a button is held down, and the room leader accepts everyone who comes in. When the room
leader turns it on, the code is hidden on the screens of all the other players too.

## Play locally

Use the Node version in `.node-version` and the pnpm version in `package.json`:

```sh
pnpm install
pnpm dev
```

Open the displayed local URL in a browser, choose a name and press Play, then
add bots or send the room code to friends. Friends must use the same reachable
server. Each browser tab keeps its own seat, so several tabs can play several people.
Refreshing resumes your seat. After closing the tab or quitting a running match, the
home screen offers to resume it while the room still exists, for seven days at most.
While others play on, a disconnected human is temporarily controlled by a bot after 60
seconds and regains control on return. When the last connected player goes, the match
pauses at once; it goes on by itself if somebody is back within a minute, and otherwise
waits for a tap.

Invitation links open a nickname-only join screen. Enter joins that room; it does
not create a bot game. The room code stays off the invitation screen. Leave returns
to the normal start screen, and a saved seat in the invited room resumes directly.

## Verify

```sh
pnpm typecheck
pnpm lint
pnpm check:version
pnpm test:version
pnpm test
pnpm build
pnpm check:bundle
pnpm check:wrangler
pnpm sim -- --games 1000
pnpm exec playwright install chromium
pnpm test:e2e
pnpm check:drand
pnpm verify:dice path/to/downloaded-proof.json
```

Browser tests use the local Worker and four isolated browser contexts. New-room
dice need no external randomness service. The optional legacy drand integration
requires its public relay to be reachable; `check:drand` waits for a real future
round and writes evidence under the ignored `.local/` directory.
CI runs the deterministic/browser flows with `--grep-invert '@live'`; the tagged
live integration is run explicitly during release verification.
Set `POLYTOUR_BASE_URL` to a branch Preview URL to run
`pnpm test:e2e e2e/room-flow.spec.ts` against the deployed Worker. The UI regression
fixture in `client-flow.spec.ts` requires the local Vite development server.

After a desktop UI change, verify all three desktop sizes, a complete four-seat
match, keyboard focus, contextual decisions, overlay dismissal, Potato PC
and Toaster. After a phone or television change, verify a phone both ways up and a
1920×1080 television, each with what the others see at the same time. Record actual
results in `docs/PLAYABLE_CHECKPOINT.md`; previous browser
results do not establish that the replacement layout passes.

## Prototype boundaries

The supplied first-city and Tokyo building costs and 200 k resort price are
implemented. Intermediate prices, rents, cards and festival behavior are still
prototype rules; exact reference parity and balance need further playtesting.
Accounts, matchmaking, rankings and premium artwork remain planned.
The scene uses original procedural geometry and an accessible light board when
WebGL is unavailable. No result on a real phone or television, frame rate included, has
been recorded yet: an emulated browser does not replace one.

Feature branches have isolated Worker Preview storage. Production deploys from
`main`; see the architecture document before deploying.

## Versions and releases

The application release version comes from `package.json`. It appears in the
welcome footer and the uncached `GET /api/version` response. Every pull request,
including documentation and maintenance, adds a small notes file in
[changelog.d/](changelog.d/README.md), in English and in French, instead of editing the
changelogs or the version, so open pull requests never conflict on them. A release
(`pnpm release:prepare`) folds the pending notes into [CHANGELOG.md](CHANGELOG.md) and
[CHANGELOG.fr.md](CHANGELOG.fr.md) and bumps the version; see [docs/RELEASING.md](docs/RELEASING.md). Codex and
Claude Code follow the same workflow in [AGENTS.md](AGENTS.md). CI blocks a pull
request or merge-queue entry without a valid fragment.

The version moves only at releases. Include the
Git commit and deployment URL in bug reports to identify the exact build.

Polytour follows the `MAJOR.MINOR.PATCH` conventions of
[Semantic Versioning](https://semver.org/): fixes use patch releases, features use
minor releases, and `1.0.0` marks a deliberate stable launch boundary. See
[RELEASING.md](docs/RELEASING.md) for preparing versions, planning GitHub
milestones, checking compatibility and publishing a verified release.

| Doc | What's in it |
| --- | --- |
| [AGENTS.md](AGENTS.md) | Working rules for AI coding agents (Codex reads it; [CLAUDE.md](CLAUDE.md) imports it for Claude Code) |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Cloudflare system design, Durable Objects, storage, auth |
| [docs/TECH_STACK.md](docs/TECH_STACK.md) | Libraries picked, the reasons, and what we rejected |
| [docs/GAME_DESIGN.md](docs/GAME_DESIGN.md) | New-room rules v0.3, saved-room compatibility, economy, win conditions, engine contract |
| [docs/PROTOCOL.md](docs/PROTOCOL.md) | WebSocket messages and game events |
| [docs/ANIMATION.md](docs/ANIMATION.md) | Art direction, animation pipeline, signature moments, perf budgets |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Phased build plan |
| [docs/RELEASING.md](docs/RELEASING.md), [CHANGELOG.md](CHANGELOG.md) | Application versions, release records and milestone workflow |
| [docs/RANDOMNESS.md](docs/RANDOMNESS.md) | Server CSPRNG, uniform dice, seed rationale and legacy drand compatibility |
| [docs/REFERENCE_PARITY.md](docs/REFERENCE_PARITY.md) | Captured reference values and provisional economy |
| [docs/PLAYABLE_CHECKPOINT.md](docs/PLAYABLE_CHECKPOINT.md) | Verified features, simulator evidence and remaining work |
| [PRODUCT.md](PRODUCT.md), [DESIGN.md](DESIGN.md) | Product and visual direction for the playable client |
