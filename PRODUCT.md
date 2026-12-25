# Polytour

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Friends who want to play a property board game for two to eight players, each with what they have at hand: a PC with a mouse and keyboard, a phone, or a television they all look at with a phone each. A player can also start alone and add server-controlled bots. On a PC, 1280×720 is the minimum layout target, with 1440×900 and 1920×1080 as the main evaluation sizes. Phones and televisions are supported targets with layouts of their own, and every way to play can meet in one match:

| Around the table | What each device shows |
| --- | --- |
| Someone on a PC, alone or with players who share it | The whole game |
| Someone on a phone, at home or away | The whole game |
| Friends around a television, a phone each | The table on the television, each player's answers on their phone |
| A PC plugged into a television, its player holding a phone | The same, and the PC takes the answers again when the phone is gone |
| Any of these with friends playing from elsewhere | Each device keeps its own view of the same match |

A player can move from one to another during a match, and a player who shared a screen can move to their own phone with everything they own.

## Product Purpose

Create rooms, invite friends with a room code, and finish a real match: roll two dice, travel, buy and develop destinations, collect rent, and compete for the winning portfolio.

## Positioning

The user asks for a property game without paid advantages and with honest randomness. Each new match uses fresh cryptographic randomness on Cloudflare for every roll, without waiting for drand. Dice use uniform rejection sampling. Neither dice selection nor cash is controlled by the client. Saved drand matches keep their existing commitments and proof export for compatibility.

## Operating Context

The existing architecture specifies a Cloudflare Worker, one authoritative Durable Object per room, deterministic shared rules, and events driving animation. A room has eight seats, four in rooms opened before version 0.9.0, and starts with two or more players. Play opens the lobby with its creator alone; a friend entering the code takes an open place, or a bot's once the room is full, and any seated player can seat someone sharing their screen. The room leader (its creator until they pass the role on) adds or removes bots, starts, locks the room so newcomers wait for approval, hands a bot's place to someone who arrived mid-game, and brings everyone back to the lobby for another game. Reconnection restores the player's seat from a credential stored in the current browser session. A television can open a room too: the first person who joins it leads. During a match, the board occupies the viewport of a PC and the players stand around it as compact portraits. Contextual decisions appear when needed; journal, proof, instructions, room information and tile details are closed by default.

## Capabilities and Constraints

- The first playable slice uses a 32-tile board, purchase and development choices, rent, island, travel, championship, cards, and bankruptcy rules implemented in the shared engine. A pending payment decision belongs to its actual debtor, even during another player's turn.
- The user confirmed a default 2,000,000 starting cash, 400,000 start salary, three initial festivals, line and triple-monopoly victories enabled, and an adjustable 20/60/120-minute match duration. Cash, salary, festival count, decision duration, direct hotel purchase, doubles, and gift bankruptcy are room settings. New matches automatically use server Web Crypto.
- Cheap-end captured costs are 60,000 land, three 50,000 houses, and a 150,000 hotel; Tokyo costs are 400,000 land, three 200,000 houses, and a 500,000 hotel. Intermediate cities, rents, taxes, and card effects are provisional tuning, not an exact-parity claim.
- New rooms limit an initial purchase to three houses. A hotel requires a later landing on an owned three-house city and a completed lap, unless the host explicitly enables direct hotels. Existing rooms keep their frozen earlier rule. Construction choices show the total cost or additional payment and the rent from the shared engine's candidate-state calculation.
- No payments, paid dice, paid boosts, or account progression belong in the first match.
- Production publication, durable user accounts, trading, advanced physical dice, and cosmetic purchases are separate work.
- New rolls require no external randomness service. Saved drand matches still honor their committed round, without silently changing their source mid-game.
- Host settings remain a local draft until explicitly saved. A room cannot start with unsaved edits. The match toolbar counts down to the server-provided end time.
- Room sliders support precise cash/salary entry; duration and decision time use discrete choices. Illustrated decisions at the bottom of the board separate comparing an option from confirming it. Chance cards show their effect before event playback resumes; the server clock continues while the bounded reading moment is open.

## Brand Commitments

Polytour is the existing name. The user supplied board-game screenshots as references for feel, values, and room settings, and asked about Three.js. On 1 October 2026 the user clarified that the game is for PC first (phones and televisions joined it in December 2026) and should follow the familiar property-board game composition: a large central isometric board, player information at the corners and discreet menus. The latest reference requires a shallow, clear board with simple low-poly buildings, readable printed city names and prices, and much less raised scenery. Retain readable motion and distinct player colors, with a sunburst sky around the board and a grassy center. The user selected a travel progression from affordable French cities toward international cities, finishing with Osaka and Tokyo. Build original geometry; do not import competitor branding, characters, or artwork. The interface now supports French and English, with French as the default. Instructions name the actual game action; remove hollow marketing slogans. The welcome screen offers play, room creation/joining and three quick-setting sliders beside the board.

## Evidence on Hand

The architecture and animation documentation live in `docs/`. Screenshots and explicit values supplied in this chat establish the visual reference, default room settings, and two price endpoints. This prototype distinguishes those confirmed values from the intermediate economy still to compare and tune.

## Product Principles

- A complete playable match precedes breadth of features.
- The same server rules govern humans and bots.
- Player choices stay legible while animation catches up.
- Explain server randomness honestly; never claim a publicly verifiable proof for Web Crypto dice.
- The room code and reconnect path make playing with friends practical.
- The board leads the experience on a PC and a television; the interface supports the match without occupying its play area.
- No device is a dead end: when one is gone, what is left still lets its player play.
- What only concerns one player shows on their own device, and what concerns the table shows where everybody looks.

## Connection diagnostics

Debug shows connected players' Cloudflare ingress routes toward their shared GameRoom and its local SQLite database. A small history graph measures the room WebSocket round trip every five seconds only while the view is visible. The public Worker endpoint is shown; unhelpful jurisdiction and physical DO host/DC rows are omitted. No player IPs, credentials or database contents are exposed. Latency probes add no Worker HTTP calls and do not touch SQLite. A routing snapshot is requested once on opening or reconnecting; its handler reads no game database rows, though waking the DO may run its normal schema initialization.

## Accessibility & Inclusion

Players are identified by color only, with names wherever text refers to them; there are no per-player symbols. All decisions, room controls, and tile inspection have keyboard-accessible DOM controls. Respect reduced motion and recover automatically from delayed events or hidden tabs. A pause menu offers continue, personal settings and leave; every human must agree before a shared match stops. The same personal settings panel opens from the lobby gear and pause menu. Language stays in view beside the setting categories; graphics, board size and motion choices persist together and synchronize between tabs. Reduced motion follows System, On or Off across the scene and interface. Audio holds the mute switch, separate volumes for the music and the sound effects, and the credits; a speaker button mutes everything from the lobby and the match toolbar. Debug and its network indicator appear only in development or with ?debug. Cloudflare's HTTP round-trip time is measured through a static asset that bypasses the Worker; Debug shares that measurement and shows the contacted host and Cloudflare entry point with its region. A small bottom-right indicator such as `AMS · 42 ms` refreshes every five seconds throughout the visible, connected match in debug mode. Room WebSocket diagnostics run only while Debug is open. Money, deadlines and essential labels must remain legible at the minimum desktop target, and overlays must preserve keyboard focus and dismissal. On a phone every action needs a target of at least 44 px; on a television, text is read from a sofa and a remote has only four arrows and OK. These layouts must not compromise the desktop board.
