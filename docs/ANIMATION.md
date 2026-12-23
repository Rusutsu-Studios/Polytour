# Visual direction & animation

The PC game should feel like a **premium toy diorama**: a chunky, softly lit 3D board
filling the play viewport, pieces with weight and bounce, money that *flies*. A
pale water surround, a small living town in the center and a light track support
the original geometry.
The players share one line at the top; only the current decision opens a
sheet beside the board. Journal, proof, instructions and inspection tools stay
closed until requested. Every event the
server sends should have a satisfying, readable animation.

This document defines direction and planned animation budgets. Implemented and
verified behavior is recorded separately in [PLAYABLE_CHECKPOINT.md](PLAYABLE_CHECKPOINT.md).

## Art direction

- **Style:** stylized low-poly with soft gradients, baked ambient occlusion, rounded
  bevels. Think "collectible toy", not realism. Each country gets a distinct color
  and a signature landmark model.
- **Camera:** fixed isometric framing with an orthographic camera for the PC
  board, aimed from the Start corner: Start sits at the front and play leaves it
  to the left, clockwise on screen. Default view keeps all corners visible
  between the player line and the action under the board; any future action shot must
  return to that frame and preserve access to the current decision. Geometry
  lives in `client/scene/board-layout.ts` and its orientation is unit-tested.
- **Player view:** Video sets local board zoom from 80% to 200% in 10% steps,
  saved for this browser. In a match, wheel, +/- keys, touch pinch and laptop
  trackpad pinch zoom the view. Trackpad Ctrl+wheel events without a physical
  Control key press stay on the board; deliberate Ctrl+wheel and browser
  keyboard zoom shortcuts keep their native behavior. A left-button grab on the
  board's tiles, center or edges orbits gently
  after an 8px threshold: horizontal drag turns around it and vertical drag moves
  between a low and overhead view. Projection scale stays fixed while orbiting;
  wheel/pinch and explicit zoom controls alone change magnification. The high
  view can extend beyond the frame; Shift-drag reaches its edges within the
  rotation-aware pan bounds. A simple
  click still inspects or chooses a tile. Empty background and floating controls,
  including the Roll button and sale quotes, never start a grab.
  Reset board view in the game toolbar, Default view in Video (or 0 while unlocked)
  restores 100%, the initial orientation and centered pan. Lock board view is
  saved locally and blocks gestures, keyboard shortcuts and Video zoom controls;
  touch and trackpad pinches cannot magnify the page while locked. The two reset
  buttons remain usable. Lobby previews use only Video controls.
  The accessible flat-board fallback keeps camera controls unavailable.
  Gestures apply immediately. Reset buttons and the 0 shortcut ease zoom,
  orientation and pan back to the default view over 0.55 seconds. Reduced
  motion resets immediately, and a new gesture interrupts the reset.
  The Director never writes this preference or the user's board transform.
  Framing and sale quotes share the same local transform and projection. View changes never cancel an event animation, advance the
  event queue, change a shared rule or send a server intent.
- **Lighting:** one warm key light with soft shadows (or baked + `ContactShadows`),
  cool fill, environment map for subtle reflections on coins and landmarks.
- **Post:** ACES/AgX tone mapping, *selective* bloom (coins, landmarks, UI glows only),
  light vignette, SMAA. Bloom and shadows are the first things to drop on low tiers.
- **Player identity:** 4 colors chosen to be color-blind distinguishable, used on
  pawns, roofs, ownership flags, rents and the player line. Each pawn and portrait also
  wears its own hat. No per-player symbols or icons.
- **UI:** white sheets at the edges of the board, one player line with bold tabular
  numerals and the roll button alone under the board; [DESIGN.md](../DESIGN.md)
  is the reference. Avoid permanent sidebars, oversized card grids and glass
  overlays that cover the board. Details open as dismissible sheets or dialogs.
  Money changes remain readable without growing the player line.

## The Director (event → animation pipeline)

```mermaid
flowchart LR
  WS[events from server] --> Q[Director queue]
  Q -->|next event| H[handler for event.type]
  H -->|GSAP timeline / Motion| SCENE[R3F scene + HUD]
  H -->|await finished| V["viewState = applyEvent(viewState, event)"]
  V --> Q
  SS[(serverState)] -.-> UI[decision buttons use serverState + deadline]
  V -.-> HUD[HUD shows viewState]
```

- `serverState` is always the truth; `viewState` lags behind it until animations finish.
  Both are advanced with the engine's shared reducer `applyEvent`: `serverState` as
  soon as an event arrives, `viewState` when its animation finishes.
- Scene handlers are `async (event, ctx) => void` and resolve within their shared
  `shared/board/timing.ts` budgets. The server includes those motion budgets in
  decision deadlines, including the chance card's reading hold, so a decision
  clock never runs during an animation. Continue and Escape can end the card early.
- **Bot pacing:** a bot acts only after the events that opened its decision have
  played at 1×, plus a short pause (`BOT_TIMING`: 0.7 s before a roll, 1.4 s
  before a choice). The engine's `botDecisionAt` derives that moment from the
  decision deadline, so the Durable Object never computes it, and a bot's turn
  reads like a player's instead of a burst of events.
- **Playback:** game-event animations play at their normal rate. The Director's
  per-event `playbackRate` applies only to automatic catch-up, through each GSAP
  timeline and the card reading hold. DOM panel transitions use fixed durations.
- **Catch-up:** one server action arrives as one batch and always plays at the
  normal rate, however many events it holds. Only a view two or more batches
  behind the server plays at 2.5×; beyond 40 queued events, or when the tab was
  hidden, it snaps straight to `serverState`.
- **Tab hidden:** `document.visibilitychange` → snap on return, don't queue minutes of animation.
- **Confirmed pause:** the Director cancels unfinished choreography and snaps to
  the authoritative state immediately. Decorative town motion and the decision
  bars stop; settings remain interactive. On resume, clocks use the engine's
  shifted deadlines. The multiplayer vote itself leaves normal playback running.
- **Decision UI** appears only when the Director has drained the events that led to
  the decision - so the purchase panel never appears before the pawn lands.
  Identify the actual `pending.seat`, including off-turn forced payments, and
  keep tile name, owner, price and rent beside the available actions.
- **Forced sales** keep the board interactive. Eligible owned properties receive
  white faces, outlines and keyboard-accessible proceeds buttons projected onto
  their lots; on a row of neighbours the buttons take turns nearer and farther from the
  road, so none covers another (`scene/sale-labels.ts`). Other lot faces and edges are dimmed during the choice. These
  temporary materials restore the ordinary board as soon as the sale ends.
  Clicking a lot or its quote selects it; the compact sheet in the bottom corner shows
  the debt, the chosen property's proceeds and the balance after settlement.
  No property is selected automatically, and a separate confirmation sends the
  sale intent. A new decision or reconnect snapshot clears the selection.

## Signature moments

| Event | Animation | Budget |
| --- | --- | --- |
| `GameCreated` | A compass stands between the players' portraits; its needle spins onto the server-selected starter for 3.6 seconds, then the result and clockwise order hold for 3.4 seconds. Portraits receive their order numbers at the reveal. Reconnect snapshots snap without replaying it. Start playing or Escape skips; reduced motion shows the result without spinning. | 7.0 s |
| `DiceRolled` | Dice thrown from the player's side, tumble, bounce, settle on the server's values; camera micro-shake on impact; values pop above dice. Doubles: gold flash + "DOUBLE!" stamp. | 1.2 s |
| `PawnMoved` | Pawn hops tile-to-tile on an arc with squash & stretch (anticipation → hop → land squash). Each tile gives a small "press" and a soft tick sound whose pitch climbs. Camera follows with damped lerp. Teleports: pawn spins up into a light beam, lands with a ring shockwave. | 0.28 s / tile |
| `SalaryPaid` | Start tile flares; coins arc into the player's cell of the top line; counter rolls up. | 0.8 s |
| `PropertyBought` | Ownership flag/tile border sweeps in the player's color; land plot "unfolds". | 0.7 s |
| `PropertyUpgraded` | Building rises out of the tile with overshoot (elastic ease) and dust puff particles. | 0.9 s |
| Landmark | Slow-mo: camera pushes in, landmark rises, beam of light, confetti in owner color, choir hit. The most expensive moment - earn it. | 2.0 s |
| `RentPaid` | Coins burst from the payer's pawn, stream along a bezier to the owner's cell of the top line. Coin count scales (log) with amount. Big rents: screen-edge red flash, heavier coin sound, both counters tick. | 1.0–1.6 s |
| `BoughtOut` | Owner's flag tears away, buyer's color sweeps into the tile; "SOLD!" stamp; the old owner's cell reacts. | 1.2 s |
| `ChampionshipHosted` | Stadium lights sweep the board, spotlight locks on the host city, multiplier badge (×2, ×3…) slams onto it and stays floating. | 1.5 s |
| `CardDrawn` | Card flies out of the Chance deck, flips in 3D in front of the camera, holds for reading, then flies to its effect. | 1.4 s |
| `SentToIsland` | Pawn launched in an arc onto the Island corner; waves ripple; pawn gets a small life-ring. | 1.0 s |
| `MonopolyThreat` | Missing tiles pulse with a warning glow + a tense sting. | 1.0 s |
| `PlayerBankrupt` | Player's buildings crumble into particles, tiles fade to neutral, the player line marks bankruptcy while preserving player identity. | 1.8 s |
| `GameOver` | Winner's pawn and board remain visible; a results sheet opens after the celebration, with a podium of the players' pawns, one fall of confetti and the ranking. Expanded statistics are a separate optional view. | 4–6 s |

Rule of thumb: an ordinary turn (roll → move 7 tiles → pay rent) should read in
**≈ 4–5 s** at 1× (1.2 s dice + 7 × 0.28 s hops + 1.0–1.6 s rent ≈ 4.2–4.8 s).
Anything longer gets boring by round 10.

## Current construction feedback

The procedural prototype uses an owner-coloured ring and eight pooled geometric
sparks for purchase, upgrade and buyout events (1.1 seconds at 1×, after the
0.65 s cash flight). New houses, hotels and landmarks rise out of their plot one
after another with an overshoot; during that rise the instanced town draws the
next state for that one tile, and every other tile stays on `viewState`. The Director
owns the GSAP timeline; state recovery, reset and reduced motion cancel it and
hide its effects. A generation guard prevents a cancelled older handler from
hiding a newly started construction effect. These are the implemented construction
accents, not the full sound/particle specification in the signature-moment table above.

## Current models

`client/scene/models.ts` builds every toy from a few coloured parts, and
`client/scene/bake.ts` merges them into one vertex-coloured geometry, so a whole
pawn, palm island or ride costs one draw call. `client/scene/ModelBatch.tsx`
instances the buildings of the lots and of the town: each kind has a body in its own
colours and a trim (roof, awning, flag) multiplied by the owner's colour, drawn
only while that kind stands on the board.

- **Levels:** a waving flag on a round stone for bare land, one to three gabled
  houses, then a grand hotel with two wings, an awning and a golden finial.
  Saved rooms keep their stepped landmark under a golden spire. A bought beach
  gets a hut under the owner's colour beside its parasol.
- **All sides:** every building has windows on four sides because the player can turn
  the board. The front door faces the default camera.
- **Pawns:** one figurine per seat with its own hat. The hat always covers the
  top of the head and leaves the face open to the camera. `ui/PawnPortrait.tsx` draws
  the same four hats as inline SVG for the player line, the lobby, the moments and the
  podium: change a hat in both places.
- **Limits:** `models.test.ts` keeps each model on its plot and under the height that
  the framing and the town's visibility tests assume, and bounds triangle counts.
  Small details use few segments: software rendering pays for every triangle.
- **Light:** the hemisphere light leans to the right, so walls away from the sun
  stay warm without the per-pixel cost of a second lamp.

## Current town in the center

`client/scene/town-layout.ts` holds the town's geometry and
`client/scene/Downtown.tsx` draws it. Each city and resort has one plot in the
street facing its side, in play order. The plot mirrors `viewState`: an empty
outline while unsold, then the lot's level under the owner's color (a pool and parasol
for a resort). Buildings stand on a pale slab, so the printed country outline is
the only coloured edge around a plot. Buildings and trees are instanced. The two near
streets have no trees in front of them, so what is built there stays visible.

- **Construction:** the property handler that raises a lot's buildings also
  replays the town plot when its owner or level changes, with the same growth
  progress and overshoot, slightly delayed. A crane stands on the camera side of
  the plot and swings its jib during the rise. A buyout re-raises the plot in
  the buyer's color. Skip, reset and reduced motion snap it like the lot.
- **Ambient life:** seven cars circle the roundabout and visit every avenue's
  turning circle, the big wheel turns once every 40 s, the carousel spins with
  bobbing horses, a boat sails the pond, the helicopter hops off its pad every
  18 s and the four fountains pulse. Motion reads only the frame clock and
  never game state. Low graphics, reduced motion and the lobby previews keep it still.
- **Readability:** the plaza keeps the dice clear. An object may be no taller
  than its distance to the lawn edge behind it (`visibilityCap`), and the
  tallest building (0.68) stays under a die's top face. `town-layout.test.ts`
  projects every envelope through the camera against pawn spots, lot prints,
  the board road and the dice, and checks plots, trees and roads never overlap.
- **Cost:** a developed four-player board takes 172 draw calls including the shadow
  pass, against 294 before its models were baked (see
  [PERFORMANCE.md](PERFORMANCE.md#baked-models---22-december-2026)). Ambient
  life keeps the match canvas rendering at 30 fps between game animations
  instead of idling; Low graphics, reduced motion and lobby previews stay fully on demand.

## Current dice feedback

The dice take the roller's color, shake briefly on the roller's side of the
board, then fly high across the town, tumbling, and bounce to the server's values
on the central plaza. A small scoreboard then pops up with their total (gold for a
double) and holds long enough to read before the pawn sets off. The shake, throw
and reveal fit the shared 1.7 s dice budget. Pawns hop one tile per 0.3 s,
stretching in the air and squashing on landing within that hop, and
bounce on the last; a corner they only pass counts as a hop but is turned on the
road, never climbed. World Tour and card moves walk the same clockwise road, past
Start when their route crosses it; a move longer than twelve tiles hops faster and
lower so no walk takes more than 3.6 s, the longest dice walk. Reduced motion and
state recovery snap straight to the result.

## Current illustrated moments

Purchase, development and buyout sheets use original isometric pictures and one
line per building level, without explanatory sentences: the title, city, price, rent
and remaining cash say it. They dock opposite the space they are about, and the camera
frames the board in the rest of the window so that space and the pawn stay visible, also
when the player has zoomed in. GSAP moves that frame (`scene/use-board-frame.ts`); it holds
between linked decisions and while dice, pawns or money move, and reduced motion cuts to
it. A level this
player cannot take yet (the staged hotel, or one they cannot afford) stays
visible, greyed out with a padlock, and its reason is written under it or opens in a
small hint on hover or keyboard focus. Unavailable actions use the same hint for cash,
connection, selection and setup requirements; they stay inert when activated. The dialogs
preserve the authoritative decision deadline and submit only the confirmed legal
action. Native dialogs protect keyboard focus; Escape minimizes a choice without
spending money. The minimize button uses a horizontal line; the tab it leaves
keeps the decision title and live countdown and restores the selected option.

Inspecting a space opens the same sheet beside the board. It shows the
owner, the rent due there now, and the buyout price or purchase price. A table
gives the cost and rent of every building level, with the current one marked. A
city's festival or complete country bonus adds its own column. Resorts list their
rent by how many resorts the owner holds. Every figure comes from the shared
engine (`propertyRentAt`, `rentBoost`, `buyoutPrice`), never from UI arithmetic.
The card describes only the clicked space;
close it and select another space on the board to inspect that space.
Escape, the close button or a click on the water closes it. Whatever is in sight beside
it answers the first press: another space replaces it, a button does its work.

Saying yes to a purchase, a building or a buyout plays in the picture of the sheet itself:
the houses hop and land on their lot (360 ms, each 40 ms after the one before), a puff of
dust spreads as they touch the ground, and the flag of the new owner is planted. CSS plays
it (`payoff-*` in `ui/PlaceSheet.css`) from the moment of the press, while the server
answers. It is no event of the Director: the intent has already left, no deadline and no
later animation waits for it. When the sheet closes first, `ui/sheet-motion.ts` carries
the animation on in the picture that fades, then lets it go. A refusal takes the flag back.
Reduced motion shows the flag planted and nothing moves.

The home page and the lobby show one board that stays mounted (`ui/ShellBoard.tsx`). When a
room opens or is left, it slides and scales from its old place to the new one in 320 ms
while the panel opens. Reduced motion puts it there at once. The match mounts its own
board under the opening.

The Director now has a separate DOM presenter alongside its scene animator.
A drawn card is a moment: an isometric scene with the pawn of the player who
drew it, its title and one short line; How to play holds the detailed rules. A card, tax or
refusal that concerns a player of this screen takes the stage. The same event for somebody
else is a small non-modal note at the bottom right, written about that player, and the board
stays usable. Both hold for the same reserved time and fade inside it. Card effects land on the board: Earthquake
(`PropertyDowngraded`, 2 s) shakes the hit city, sinks it into dust under a red
ring and raises what still stands; Power Cut flashes a dark ring and leaves the
lot darkened while the power is off; Land Swap rings each city in its new
owner's colour. The game log names the city and its owner.
`CardDrawn` waits for a bounded illustrated reading moment (eight seconds at
normal speed, at least six during automatic catch-up) before the subsequent
effects play. Continue and Escape resolve that moment; state recovery, snapshot
replacement and reconnect cancel it. This reading hold uses the existing
decision clock; the engine reserves its full budget before the next decision or
bot action. A `MoneyTransferred` event with reason `Tax` opens a matching
six-second payment popup for every observer, naming the payer and exact amount.
Its hold runs alongside the money animation and ends before the next event.
A `PurchaseUnaffordable` event opens a four-second illustrated notice for every
observer: the city with its buildings under the owner's roofs and flag, the price on a
sign and the buyer's pawn beside it, above one sentence naming the player ("you" on their own screen),
the city, its price and their cash. All three share one card
(`ui/MomentCard.tsx`), on the stage or as a note: the reading time runs along the foot of the picture.
Reduced motion keeps a static card and its instructions, without that line. The
drawings are documented in [CARD_ART.md](CARD_ART.md).

Four capped banknote reserves and coin piles sit just outside the track. Bundles
of printed notes, their straps in the owner's colour and star-stamped coins are three
instanced meshes. Salary, rent, transfers,
purchases, building, buyouts and sales animate a pooled bundle along the actual
payer/recipient path, using the existing 200 ms money or 450 ms property budget.
Cancelled timelines cannot hide a later effect. Static reserves follow view
state; the DOM HUD remains the exact cash display. Salaries, taxes, fees and card
payments fly to and from a small bank printed on Start's right-hand side, clear
of the pawns' inner quarter, so system money has a visible home. Purchase,
building and sale money flies between the player and that lot instead.

## Dice: deterministic result, physical feel

The server decides the dice. The client must *show* those exact values.

- **Phase 3 (ship first): keyframed throw.** GSAP timeline: arc + random spin that
  ends in the quaternion showing the target face, with 2–3 bounces via a custom
  bounce ease. Fast to build, fully controllable, looks good with contact shadows.
- **Phase 5 (upgrade): physics with face remapping.** On `DiceRolled`, run a
  headless Rapier simulation of a random throw to rest (a few ms), **recording each
  die's transform at every step**, and read which face ended up on top. Then rotate
  the die's *visual mesh* relative to its rigid body so that face shows the server
  value, and play the recorded frames back. Play back the recording rather than
  re-simulating, so the visible throw is guaranteed to match the one that was
  measured. Real physics, guaranteed result. Rapier is lazy-loaded only when the
  scene is.

## Motion language

| Purpose | System | Ease | Duration |
| --- | --- | --- | --- |
| Things appearing (buildings, cards) | GSAP | `back.out(1.7)` / `elastic.out(1, 0.5)` | 0.4–0.7 s |
| Things leaving | GSAP | `power2.in` | 0.2–0.3 s |
| Camera moves | GSAP | `power3.inOut` (or `expo.inOut` for big pushes) | 0.6–1.2 s |
| Pawn hops | GSAP | custom hop ease; squash 0.85/1.15 on land | 0.28 s |
| HUD money counters | Motion (`animate()`) | `easeOut`, duration scales with log(amount) | 0.4–1.0 s |
| UI sheets and panels | CSS and `ui/sheet-motion.ts` | `cubic-bezier(0.2, 0.75, 0.2, 1)`; `ease-in` to leave | 0.14-0.32 s; 0.16 s to leave |

Game-event budgets are at 1× and divide by the Director's per-event `playbackRate`
only during automatic catch-up. UI transitions keep their normal durations.

Consistency matters more than any single animation: reuse these presets from
`client/director/easings.ts`, don't invent per-component curves.

## Sound

The game must feel alive without becoming a stream of noises: real, short,
recognizable recordings, chosen by ear, and one main sound per action.

`client/audio` registers as a presenter of the Director, like a dialog. It never
delays the queue. `cues.ts` maps an event to its sound and to the moment of the
animation it belongs to; `game-sounds.ts` decides whether it plays.

| Event | Sound | Heard by |
| --- | --- | --- |
| `DiceRolled` | dice on the board, at first impact | everyone |
| `PlayerMoved` | one soft wooden knock per tile, at least 280 ms apart, pitch climbing | everyone |
| `PropertyBought`, `PropertySold` | till, banknote counter | everyone |
| `RentPaid`, `SalaryPaid` | coins, slot machine (as the pawn reaches Start) | the player who earns it |
| `SentToIsland` | splash | everyone |
| World Tour departure | plane | everyone |
| `ChampionshipChanged` with a host | whistle | everyone |
| `TurnAdvanced` | desk bell | the screen whose turn begins |
| `GameOver` | crowd | everyone |

Construction is silent on purpose. Rent paid, taxes, Chance cards, buyouts and
bankruptcy have no sound yet.

Rules that keep it quiet:

- One main sound at a time. The next one takes over after the current one has been
  heard for 600 ms; only the latest one waits. Nothing interrupts the final crowd.
- The same action within 1.5 s makes no second sound.
- Knocks are about 13 dB below the dice and stop under any main sound.
- Other players' actions play at 60% of the volume of one's own.
- Nothing plays while the view catches up, and recovery cancels what was pending.
- Muting or hiding the tab stops the current sound and everything planned after it.

Music: one piece in the lobby, a shuffled playlist of five in a match, 3 s
crossfades between pieces and 2 s between scenes. It pauses when the tab is hidden
or the sound is muted, resumes where it was, and steps back behind the final crowd.
`track.ts` plays it through a bare media element and never seeks: Workers Static
Assets ignore range requests, so Chromium can only seek a streamed piece to its
start. The Vite dev server accepts them and hides the problem; check music changes
on the production build.

Levels: every file is built at the same loudness, so `mix.ts` is the only place
that decides what stands out. Volumes (music, effects) and the mute are saved with
the other preferences. The audio code and files load after the first click or key,
which browsers require before any sound anyway; muted, nothing is downloaded.

To add or replace a sound: declare it with its source and licence in
`catalogue.ts`, map it in `cues.ts`, give its cut in `tools/audio/build.ts`, then
run `node tools/audio/build.ts <folder of originals> <id>`. Accept only licences
that allow commercial use and redistribution.

## Performance rules for the scene

- Tiles, houses, coins, and particles are **instanced**. Target < 150 draw calls.
- Never allocate in `useFrame`; keep temp `Vector3`/`Quaternion` objects module-level.
- `frameloop="demand"`; call `invalidate()` from GSAP's `onUpdate`. The town's
  ambient life adds a capped 30 fps `invalidate()` loop to the match board;
  Low graphics, reduced motion and lobby previews skip it and render only on demand.
- The prototype's optional **Low graphics** setting uses DPR 1 and disables live
  shadows and pauses decorative town and selection motion. Game-event animations
  remain enabled. High keeps DPR ≤ 1.5 and a 2048² shadow map. Before joining,
  Settings > Video presents **Potato PC**, Low and High side by side. During a
  match the same panel is under Pause > Settings > Video. Potato PC
  uses DPR 0.75, no live shadows or ambient motion, and omits the central town,
  cash reserves, beach parasols and corner models. It retains corner labels,
  property buildings, flags, shields, kept cards, dice and pawns. While the
  reduced-motion answer is System, Potato PC also reduces motion, so game events
  jump to their result; choosing Off in Accessibility plays them in full. No
  graphics tier ever changes the saved motion answer. Switching tiers keeps the
  Canvas and WebGL context.
  All three use the same saved personal preference before joining and in a match. See
  [PERFORMANCE.md](PERFORMANCE.md) for the software-rendering comparison and limits.
- Particles: one pooled `InstancedMesh` per particle type, recycled.
- Text in 3D (multiplier badges, floating numbers): drei `<Text>` with a pre-generated
  SDF font, or HTML overlays via drei `<Html>` sparingly (they're DOM nodes).
- Planned quality tiers (auto via `PerformanceMonitor`, override in settings):

| Tier | DPR | Shadows | Bloom | Particles | MSAA/SMAA |
| --- | --- | --- | --- | --- | --- |
| Low | 1 | baked only | off | 30% | off |
| Medium | ≤ 1.5 | contact shadows | selective, half-res | 60% | SMAA |
| High | ≤ 2 | soft shadow map | selective, full-res | 100% | SMAA |

## Accessibility

- `prefers-reduced-motion`: no camera shake, no slow-mo, camera cuts instead of
  sweeps, particles at 30%, but keep money flow animations (they carry information).
- Every color-coded thing also has an icon or pattern.
- All decisions reachable by keyboard; names, prices and prompts ≥ 14 px and captions ≥ 13 px at 1280×720; numbers have
  sufficient contrast over the 3D scene (panel backgrounds, not raw text on the board).
- Validate the whole board, the player line, contextual choices and dismissible tools
  at 1280×720, 1440×900 and 1920×1080. Preserve reduced motion and keyboard focus.
  Mobile remains best effort; physical phone FPS is not an acceptance criterion.

## References to study (for feel, not assets)

Business Tour and Modoo Marble / "Let's Get Rich" for pacing and win-condition drama;
Monopoly GO! for money/dice juice; Mario Party for board-camera choreography;
the "Juice it or lose it" talk (Jonasson & Purho) for feedback layering.
