# Visual direction & animation

The PC game should feel like a **premium toy diorama**: a chunky, softly lit 3D board
filling the play viewport, pieces with weight and bounce, money that *flies*. A
sunburst sky, a garden or a small living town in the center and a pale track support
the original geometry.
Compact player HUDs sit at the corners, two per corner from five players on, each with
its cash and, on a plate under the piece, its rounded net worth; only the
current decision opens a
contextual action panel. Journal, proof, instructions and inspection tools stay
closed until requested. Every event the
server sends should have a satisfying, readable animation.

This document defines direction and planned animation budgets. Implemented and
verified behavior is recorded separately in [PLAYABLE_CHECKPOINT.md](PLAYABLE_CHECKPOINT.md).

## Art direction

- **Style:** stylized low-poly, drawn like an illustration: flat colors in three
  shades, without any line around the pieces, and rounded bevels.
  Think "collectible toy", not realism. Each country gets a distinct color and a
  signature landmark model.
- **Camera:** fixed isometric framing with an orthographic camera for the PC
  board, aimed from the Start corner: Start sits at the front and play leaves it
  to the left, clockwise on screen. Default view keeps all corners visible
  between the top tools and the bottom choice; a close-up returns to that frame
  and preserves access to the current decision. Geometry
  lives in `client/scene/board-layout.ts` and its orientation is unit-tested.
  In a match the board takes all the height between the clock and the roll button:
  `MATCH_FRAME` in `client/scene/board-framing.ts` holds the sizes of both, so change
  them there and in their stylesheets together. The tags under the top bar hang from
  its two ends, on either side of the stadium at the back corner. `e2e/board-room.spec.ts`
  checks at every desktop size that no piece of the interface stands on the board.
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
  Gestures apply immediately; the zoom of a wheel is saved once, when it stops,
  because a saved preference draws the whole match again (`when-quiet.ts`).
  Orbit is free while the button is held. On
  release, yaw eases over 0.35 seconds to the nearest quarter turn, where the
  four sides look equally long, and the chosen tilt, zoom and pan stay. A new
  grab takes over from the settle; zooming does not stop it. Reduced motion
  settles at once. Reset buttons and the 0 shortcut ease zoom,
  orientation and pan back to the default view over 0.55 seconds. Reduced
  motion resets immediately, and a new gesture interrupts the reset, which
  still leaves the board on a quarter turn.
  The Director never writes this preference or the user's board transform.
  Framing and sale quotes share the same local transform and projection, and so
  does the marker over the space of a decision. A tray that would cover that space
  slides the whole board stage up in CSS; the camera is left alone. View changes never cancel an event animation, advance the
  event queue, change a shared rule or send a server intent.
- **Close-ups:** on a phone or a tablet the board is small, so it comes closer by
  itself to what happens in one place: a pawn on its way, a purchase, a building, a
  buyout, the cup of the championship or an attack card. A space becomes about 46 CSS
  pixels wide, with a zoom from 125% to 190%, and never less than the player's own. The
  view comes in 0.45 seconds, goes after the pawn, stays 0.45 seconds at the end and
  goes back in 0.5. Two events in a row are one close-up. Dice, an exchange of cities
  and money between players cross the table: they are seen on the whole board. A
  close-up never makes an event longer. It lets go in 0.25 seconds when a finger takes
  the board, when spaces are to be picked and when a choice of this screen stands over
  one. There is none on a computer, on a television, in a locked view, while the view
  catches up, or on Potato PC and Toaster. It lies over the player's own view:
  `use-board-shot.ts` moves only the camera, so React state and the `data-board-*`
  attributes always tell the view at rest, and `data-board-shot` says that the board is
  elsewhere for now. Its numbers are in `BOARD_SHOT` of `client/scene/board-shot.ts`.
- **Lighting:** one ambient light and one warm sun with soft shadows, both set in
  `client/scene/toon.ts`. There is no hemisphere or fill light and no environment
  map, so shades stay flat. Only the players' pieces, the golden cup and the glass of
  the landmarks shine, with painted glossy matcaps.
- **Post:** ACES/AgX tone mapping, *selective* bloom (coins, landmarks, UI glows only),
  light vignette, SMAA. Bloom and shadows are the first things to drop on low tiers.
- **Player identity:** one color per seat, used on pawns, roofs, ownership flags,
  price strips and corner HUDs. Color is the only player marker: no per-player
  symbols or icons. An owned lot prints its rent in ivory on a strip in its
  owner's color; a free lot prints its price in ink on concrete, so taken and
  free lots differ before anything is read. `readability.test.ts` keeps rents at
  least 20 px tall at 1280x720 and their contrast at 4.5 or more on every color.
- **Whose spaces:** the house under a player lights up everything they own and dims the
  rest of the board, under the pointer or for as long as it stays pressed
  (`ui/useSpotlight.ts`). It is a local look, never an event; Escape or the next choice
  ends it.
- **Whose turn:** the medallion in turn grows inside its yellow clock ring, with a
  short label beside it saying what its player is doing. The label hides when a
  lower-center panel already says it. The pawn in turn stands on a gold disc under an arrow
  in its color, and the resting dice take that color too. It is also the only
  solid pawn, with anyone who must decide during that turn (`pawn-look.ts`). Your own card is
  tinted and your own pawn has the word "You" on the ground at its feet, where it hides
  no name and no price; behind somebody on Start it goes over the head. A screen shared
  by several players has no such word.
- **Busy tables:** above four players two banknote reserves share each edge of the
  board, and every portrait shows how many properties its player owns.
- **Player colors:** red, blue, yellow and green, then mint, black, orange and pink.
  Light colors carry dark text (`PLAYER_INKS`), and colored text on ivory uses
  `PLAYER_TEXTS`.
- **UI:** corner medallions whose ring is the turn clock, amounts in fixed-width
  figures, and one action area at the bottom center. See [DESIGN.md](../DESIGN.md).
  Avoid permanent sidebars, oversized card grids and glass overlays that cover the
  board. Details open as dismissible popovers or dialogs. Money changes remain
  readable without growing the HUD.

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
- Each event has its number in the match and a `reveal()` in its context: whoever shows
  it calls that once the result is on screen (the dice lie still, the wheel stops, a card
  is there), and the Director does so at the end otherwise. A television tells the phones
  in front of it with that, and they wait for it (`ui/controller/pace.ts`).
- A presenter plays beside the scene. When everyone must read something *before* the
  scene moves, its optional `announce` runs first and the event waits for it: the
  notice of three doubles closes, then the pawn drops onto the Island.
- **Silent events:** a decision that opens or closes, a phase and a turn that passes play
  nothing (`SILENT_EVENTS` in `director.ts`). Every handler still hears of them in order,
  but the queue does not wait: the page draws the match once for all of them instead of
  once each. A choice can therefore follow another one with no drawing in between, even
  that of another player of the same screen: a component compares the seat or the
  decision, it never waits to see none. An event that gains an animation leaves that
  list and gets a time in `animationBudget()`.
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
- **Slow drawing:** a timeline follows the clock, not the number of frames. GSAP's
  lag smoothing is set so that one frame moves it by up to half a second; by default
  a longer frame would count as 33 ms, and a board drawn less than twice a second
  would play a roll for half a minute.
- **Tab hidden:** `document.visibilitychange` → snap on return, don't queue minutes of animation.
- **Confirmed pause:** the Director stops what is playing, stands on the state it
  started from and keeps it at the head of the queue with all that follows. On
  resume it plays again from its beginning at the normal rate, so nobody comes back
  to a roll that was already over behind the menu; switching tabs meanwhile loses
  nothing either. With nothing playing, the paused state shows at once. Decorative
  town motion and the decision bars stop; settings remain interactive. On resume,
  clocks use the engine's shifted deadlines. The multiplayer vote itself leaves
  normal playback running.
- **Decision UI** appears only when the Director has drained the events that led to
  the decision - so the purchase panel never appears before the pawn lands.
  Identify the actual `pending.seat`, including off-turn forced payments, and
  keep tile name, owner, price and rent beside the available actions.
- **Forced sales** keep the board interactive. Eligible owned properties receive
  white faces, outlines and keyboard-accessible proceeds buttons projected onto
  their buildings, clear of every rent. Other lot faces and edges are dimmed during
  the choice. These temporary materials restore the ordinary board as soon as the
  sale ends.
  Clicking a lot or its quote adds it to the selection and a second click removes
  it; each chosen lot takes a yellow frame and its quote a check mark. The compact
  lower-center panel shows the debt, the proceeds of the whole selection and the
  balance after settlement; a long list of names stays on one line, so the panel
  never grows over the quotes.
  No property is selected automatically, and one separate confirmation sells the
  selection, whose properties then leave the board one after the other.
  Matches whose sale closes with the debt keep one choice at a time.
  A new decision, reconnect snapshot or lost connection clears the selection;
  a pause, its vote or another player's change of control does not.

## Signature moments

| Event | Animation | Budget |
| --- | --- | --- |
| `GameCreated` | The opening wheel places names on ribbons in their corners, spins onto the server-selected starter for 2 seconds, then stamps the starter in place of the question and holds it over the clockwise order for 2.5 seconds. Name badges show their colours while spinning and receive order numbers at the reveal. Reconnect snapshots snap without replaying it. Nobody can skip it, because the server waits for the whole wheel before the first move. A television waits up to 8 seconds for its board and then shows the whole wheel, and the phones in front of it name nobody before it does. The pointer turns on Potato PC and Toaster too, because the draw is the point. | 4.5 s |
| `DiceRolled` | Dice thrown from the player's side, tumble, bounce, settle on the server's values; camera micro-shake on impact; values pop above dice. Doubles: gold flash + "DOUBLE!" stamp. | 1.2 s |
| `PawnMoved` | Pawn hops tile-to-tile on an arc with squash & stretch (anticipation → hop → land squash). Each space goes down under it like a piano key, and a soft tick sound whose pitch climbs. On a phone or a tablet the board comes closer and goes after the pawn (see Close-ups). Teleports: pawn spins up into a light beam, lands with a ring shockwave. | 0.28 s / tile |
| `SalaryPaid` | Start tile flares; coins arc into the player's corner HUD; counter rolls up. | 0.8 s |
| `PropertyBought` | Ownership flag/tile border sweeps in the player's color; land plot "unfolds". | 0.7 s |
| `PropertyUpgraded` | Building rises out of the tile with overshoot (elastic ease) and dust puff particles. | 0.9 s |
| Landmark | Slow-mo: camera pushes in, landmark rises, beam of light, confetti in owner color, choir hit. The most expensive moment - earn it. | 2.0 s |
| `RentPaid` | Coins burst from the payer's pawn, stream along a bezier to the owner's corner HUD. Coin count scales (log) with amount. Big rents: screen-edge red flash, heavier coin sound, both counters tick. | 1.0–1.6 s |
| `BoughtOut` | Owner's flag tears away, buyer's color sweeps into the tile; "SOLD!" stamp; the old owner's corner HUD reacts. | 1.2 s |
| `ChampionshipChanged` | The cup flies from the stadium (or its previous city) and lands on the host city: the stadium's gold cup turns slowly on a slim pole in its garland, in a soft light, above a small ×2, ×3… tag that stays. A top-bar chip names the city and its rent multiplier for the whole championship. | 1.6 s |
| `CardDrawn` | A tilted band of rays opens across the window, the card pops onto it (or drops, for a bad one), its title is stamped and it holds for reading. | 0.9 s, then the hold |
| `SentToIsland` | Pawn launched in an arc onto the Island corner; waves ripple; pawn gets a small life-ring. After three doubles in a row, a painted scene on the band for everyone gives the reason first, then the pawn leaves. | 1.0 s, after 4.0 s of reading for three doubles |
| `MonopolyThreat` | Missing tiles pulse with a warning glow + a tense sting. | 1.0 s |
| `PlayerBankrupt` | A painted scene on the band for everyone names the player, says what their creditor gets of the debt (all of it in older rooms, where the bank covers what was missing), and how many properties are free again; the corner HUD marks bankruptcy while preserving player identity. | 5.0 s |
| `GameOver` | A podium takes the window: each player on a step in their colour, the winner larger with the cup, a painted cup with a ribbon in their colour, and the final standings beside it. One button folds it away and shows the finished board, with the spaces that won (`winningTiles`) framed and glowing. | 4-6 s |

Rule of thumb: an ordinary turn (roll → move 7 tiles → pay rent) should read in
**≈ 4–5 s** at 1× (1.2 s dice + 7 × 0.28 s hops + 1.0–1.6 s rent ≈ 4.2–4.8 s).
Anything longer gets boring by round 10.

## Current construction feedback

The procedural prototype uses an owner-coloured ring and eight pooled geometric
sparks for purchase, upgrade and buyout events (1.1 seconds at 1×, after the
0.65 s cash flight). New houses, hotels and landmarks rise out of their plot one
after another with an overshoot; during that rise the instanced town draws the
next state for that one tile, and every other tile stays on `viewState`. The Director
owns the GSAP timeline; state recovery, reset and still pieces cancel it and
hide its effects. A generation guard prevents a cancelled older handler from
hiding a newly started construction effect. These are the implemented construction
accents, not the full sound/particle specification in the signature-moment table above.

## Current models

`client/scene/models.ts` builds every toy from a few coloured parts, and
`client/scene/bake.ts` merges them into one vertex-coloured geometry, so a whole pawn,
palm island or ride costs one draw call. `client/scene/ModelBatch.tsx` instances the
buildings of the lots and of the town: each kind has a body in its own colours and a trim
(roof, awning, flag) multiplied by the owner's colour, both in one mesh, drawn only while
that kind stands on the board.

- **Drawn look:** the scenery is shaded like an illustration, in flat steps, not like
  plastic. `client/scene/toon.ts` holds the board's two lights and the three shades
  a face can take by its turn to the sun: roofs, walls toward the sun, walls away
  from it. Give new scenery `meshToonMaterial` with `gradientMap={SHADES}`; the
  players' pieces have their own lacquer and the buildings their own paint (see
  below), and tiles, lawn and the board's edge stay `meshStandardMaterial`, because
  they are flat prints.
  The ambient light reaches every side alike: a hemisphere light would put a gradient
  back into each step. It is set so that printed tiles look as bright as they did before.
- **No outline:** nothing on the board has a line drawn around it, and neither have
  the pictures of buildings and corners in the interface. On a full board, dark lines
  turned small buildings into noise. Shapes stand apart by their colours, their
  shades and their shadows. A waiting pawn has no line either.
- **Levels:** a waving flag on a round stone for bare land, one to three houses, then
  the city's own Hotel. Each country has a house of its own, from the slate mansard of
  France to the tiled roofs of Japan: small, pale, under one large roof in its owner's
  colour. Saved rooms on the first board have other cities under the same country
  letters: they share these houses, and keep one grand hotel for every city. Rooms with
  the prototype economy keep their stepped landmark under a golden spire. A bought beach
  gets a bungalow on stilts over a small lagoon, beside its parasol.
- **City Hotels:** each of the twenty cities has a famous silhouette of its own, an
  original small model without a building's name or logo anywhere in the product. All
  stand on the same base in the owner's colour under a gold line, which says "Hotel",
  and carry more of that colour above it: roofs, domes, flags, awnings.
- **How buildings are made:** each one is put together in code in
  `tools/buildings/figures/`, from the blocks of `kit.ts`: walls with bevelled edges,
  roofs, arches, trees. `sculpt.ts` joins them and works out how open every corner is, the
  soft shadow in a doorway or under a roof. `pnpm exec tsx tools/buildings/build.ts`
  drops the triangles nobody would miss and those only seen from below, then packs all
  32 into `scene/buildings/buildings.bin`. A building that has not changed is not
  sculpted again. `cities.ts` ties buildings to tiles without three.js.
- **Paint of the buildings:** `scene/buildings/paint.ts` holds the colour and the gloss
  of each part. `satin.ts` lights them with the same pictures as the pawns (see Gloss of
  the pawns), so a piece and the house behind it belong to one set: matte walls, satin
  roofs, shiny windows, gold trims. The yellow player's trims are copper, like their
  pawn's.
- **One batch:** `BuildingBatch.tsx` holds every building in one batched mesh: one draw
  call for all that stands on the lots and one for its shadows. A place changes from
  houses to a Hotel by changing the shape it shows. A spare triangle without any area
  compiles the shaders with the board's first two frames, so the first construction of
  a match does not wait for them. It takes two because three.js compiles the shader of
  the shadows again once it knows the lights.
- **Pictures:** the city card, the decision tray and the strips show the same models.
  `buildings/card.ts` draws one once per owner's colour with the small rasteriser of
  `buildings/picture.ts`, which gives each pixel the colour WebGL does.
  `LotImage.tsx` stands these buildings, a tree, a palm, a parasol or a
  sign on a block with the lot's own print from `board-textures.ts` and lays their
  shadows on it, inside `ui/CityIllustration.tsx`. A change to those files reaches the
  board and the cards together. Each picture is drawn once and shared by every size.
  It loads lazily, because it brings three.js and the buildings along: a few seconds
  into a match, or with the first card opened before that. A plain block in the
  country's colour stays in its place meanwhile, and for good if loading fails. Never
  import it, or `buildings/files.ts`, statically from `ui/`.
- **Pictures of the board:** the six pictures of `client/ui/center/` and
  `public/social-card.png` are screenshots. Take them again when the look of the lots
  changes.
- **All sides:** every building has windows on four sides because the player can turn
  the board. The front door faces the default camera.
- **Pawns:** twelve pieces of a classic board game (car, balloon, duck, top hat, sailing
  ship, train, cat, scooter, dog, globe, suitcases, dinosaur), lacquered in the player's
  colour with gold trims; the yellow player's are copper, or they would vanish.
  Pieces are objects: no smile and no eyes on a thing, only small black beads on animals.
  Each is sculpted in code, in `tools/pawns/figures/`, as a distance field: parts melt
  into each other like clay. `pnpm exec tsx tools/pawns/build.ts` turns
  the ones in `PAWNS` into `scene/pawns/pieces.bin` (one light mesh each) and into
  `public/assets/pawns/` (a portrait in each of the eight colours, from the same
  sculpture and lights), so the board and the interface always show the same piece. That
  folder also holds a plane, a rocket, an elephant and a crown, kept in reserve;
  `--look plane` draws one into `.local/pawns/` without changing the game.
- **Gloss of the pawns:** `scene/pawns/reflections.png` holds what the lacquer, gold and
  copper look like at every angle, baked in the board's own light.
  `scene/pawns/lacquer.ts` reads it by the direction a surface faces on screen: one mesh
  and one draw call per piece, and no environment map. It holds because the camera
  never turns, only the board under it does. After a change to the lights of `toon.ts`,
  build the pieces again.
- **Moods:** `ui/PawnPortrait.tsx` shows a portrait in the HUD, the lobby, the moments
  and the podium. A piece has no face: it hops with joy, leans when sad, jolts back when
  shocked and sways when dizzy, in the moment of its bankruptcy and on the podium.
  `PawnPortrait.css` gives every mood a pose first, then a movement; reduced motion keeps
  the pose alone. The piece of a player who is `away` stands as ever in its own colour
  turned down; `out` of the game, it is dark grey. Neither moves.
- **Waiting pawns:** `Pawn.tsx` draws the player in turn solid. The others are the
  same piece, evenly see-through from its top to its base and with no line around it:
  a solid base under a faint body looked like two objects. A waiting pawn is mostly
  there (65%) where it hides nothing, and fainter (32%) before a printed name or amount or
  the name of a corner, which `pawn-cover.ts` tells for its place and for the way the
  board is turned and tilted.
  It takes two passes, its depth alone and then its colours, which keeps the parts
  inside the figure out of sight. All that is solid about the pawns (the figure in turn,
  the gold disc) is drawn between them, so a waiting pawn cuts out what stands behind
  it: only the board shows through, and the colours of two players never mix. The
  look follows `viewState`, so it changes when the Director passes the turn, never
  before. Once the match is over the winner is the solid one.
- **Places on a space:** `pawn-places.ts` tells where pawns stand from how many share
  the space. A pawn alone stands in the middle of the pavement, its gold disc wholly
  inside the lines and the price readable behind it. From two to eight, each number has
  its own formation, a little smaller as it grows: a row up to three, then two rows.
  Places run from left to right and are taken in the order of the seats, so nobody
  crosses when somebody comes or goes. On a corner they fill the free inner quarter.
  Bankrupt players keep no place. Up to four pawns all stay in view; eight leave some
  with little more than their top. `pawn-places.test.ts` and `pawn-cover.test.ts` hold these
  rules.
- **Limits:** `pawns/pieces.test.ts` keeps each piece on its base, under 0.86 high and
  under 2,700 triangles, with more than a third of it in the player's own colour.
  `models.test.ts` keeps each model of the town under the height that the town's
  visibility tests assume, and bounds triangle counts.
  `buildings/buildings.test.ts` keeps every building on its plot, closed on all four
  sides and in its owner's colour, and holds the Hotels to the rules of
  `buildings/measure.ts`: 7,000 triangles each and 90,000 for all twenty, at most 0.79
  high, clear of the festival garland behind, at least 18% of the visible building in
  the owner's colour. Judge one with `pnpm exec tsx tools/buildings/sheet.ts <name>`,
  which draws it on all four sides, at real size and in the owners' colours, and prints
  these figures.
- **Light:** the lights stay put while the board turns under them, so a building has
  its bright roof, its sunny wall on the left and its shaded wall on the right on
  every side of the board.

### Championship host

`ChampionshipMarker.tsx` marks the host city without touching its lot: the
ground, the houses, the owner's color and the rent stay as they are, and nothing
outlines it, because an outline means a selected space. A host without a festival
flies a gold garland. The pole is taller over a shield. On the two front lots
before the left and right corners, the cup moves to the garland's far mast, and
beside the corner it also stands lower, since another side's rents are right behind it (`clearSide`). The
last two lots at either end of the two back sides use the far mast too: turning
the board can bring their corner to the top, right under the match toolbar.
`readability.test.ts` checks that the cup and its tag hide no rent, and that the
whole cup stays below the toolbar at five window sizes and all four sides,
whichever lot hosts. Reduced motion and Low graphics keep it still.

## Choice of board center

`client/board-center.ts` lists what can fill the middle of the board, in the order of
the picker: a mown `garden` (default), the 3D `town`, or a flat print (`classic`, `map`,
`mat`, `sky`). It is the `boardCenter` browser preference, picked under the board of the
home page or in the Video settings, also during a match. It never reaches the server:
each player sees their own. `boardCenterChosen` is saved beside it: until a player picks
one, they follow the game's default, whatever their other settings wrote down.

- `client/scene/BoardCenter.tsx` draws the ground inside the lots. A flat print is
  one 2048 px texture from `client/scene/center-prints.ts`, unlit like the lots,
  under a clear layer that carries the shadows of the pawns and the dice, on High only.
  `Downtown` is only mounted for the town, and `GardenTrees` for the garden.
- The garden is one print (`garden-print.ts`): grass mown in frames that follow the
  lots, a chalk ring round the dice, stepping stones to the four corners and
  flowers. Eight low trees stand on it (`garden-layout.ts`), placed the same on each
  quarter; `garden-layout.test.ts` proves they hide no lot and no pawn from any side.
  Potato PC leaves the trees out.
- Pawns, dice and score keep the same places on every center. Tests keep the
  resting dice clear of the printed name, and the dice and the score clear of the
  map's countries.
- A developed four-player board takes 111 draw calls on a flat print, against 159
  with the town, on High.

To add one, extend `BOARD_CENTERS`, `PRINTS` and the picker's labels, and add its
picture to `client/ui/center/`: 320x200, cut from the home board around the dice, wide
enough to show the whole middle and the lots around it.

## Current town in the center

`client/scene/town-layout.ts` holds the town's geometry and
`client/scene/Downtown.tsx` draws it, 1.1 times larger than its own units
(`TOWN_SCALE`); the dice are drawn at board scale. Each city and resort has one plot in the
street facing its side, in play order. The plot mirrors `viewState`: an empty
outline while unsold, then the lot's level under the owner's color (a pool and parasol
for a resort). Above four players the town's roofs turn neutral. Buildings stand on a pale slab, so the printed country outline is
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
  18 s and the four fountains pulse. The corners live at the same time, whatever the
  center: the stadium's cup and flags, the airport's plane, radar, windsock and beacon.
  `useAmbientLife` drives them all with one clock of its own and never reads game
  state but whether the match is running. The empty boards of the home page, the lobby
  and an invitation live like the one of a match. A paused match, a hidden tab, and a
  dialog over one of those empty boards hold everything where it stands; Low graphics
  and reduced motion show the tidy still pose. Nothing moves on the garden itself.
- **Dice and total:** the dice and the roll button keep their place on screen while
  the board turns under them (`facingPlayer`). `client/scene/dice-total.ts` places
  the total above the gap between the dice for each tilt of the board.
- **Park strips:** the grass between the streets and the lots carries loose groups of
  low trees and flower beds (`FLOWER_BEDS`), so the middle stays open and alive.
- **Readability:** the plaza keeps the dice clear. An object may be no taller
  than its distance to the lawn edge behind it (`visibilityCap`), and the
  tallest building (0.68, drawn 0.748) stays under a die's top face. `town-layout.test.ts`
  projects every envelope through the camera against pawn spots, lot prints,
  and the dice, and checks plots, trees and roads never overlap.
- **Names:** `client/scene/board-branding.ts` prints the logo and the studio's name on
  the board's thick outer side, in the same letter, size and wide spacing. The studio's
  name runs over most of its side and ends with a ringed R. They alternate around the
  board, so every quarter turn shows one of each beside the front corner, in a single
  draw call. They show at every graphics level and keep their wording in every language.
- **Cost:** a developed four-player board takes 180 draw calls on High including the
  shadow pass, against 294 before its models were baked (see
  [PERFORMANCE.md](PERFORMANCE.md#drawn-look---23-december-2026)). Ambient
  life keeps the canvas rendering at 30 fps between game animations instead of
  idling; Low graphics and reduced motion stay fully on demand.

## Current dice feedback

The resting dice take the color of the player in turn; a total stays above them
only while it belongs to that player. When the turn passes, they jump and turn once
around themselves for half a second while the new color comes up, always with the same
face on top so it never looks like a roll. Nothing waits for that jump, and a roll that
comes sooner ends it. Reduced motion changes the color at once.

Holding the roll button for more than 180 ms charges the throw (`dice-charge.ts`): the
button fills up in 900 ms while the dice lean back toward the player and shake more and
more. Leaving the button or Escape lays them down again; the space bar and a finger
charge like the mouse. A strong throw starts farther back, flies higher and spins more
(`scene/dice-throw.ts`), in the same time, so its sound still falls on the first
bounce. The whole table sees that power. A quick press, a bot and a timeout throw as
usual, and reduced motion has no charge. A flat ribbon in the player's colour follows
each die in the air, longer and wider with power, and is gone before the die lies still
(`scene/dice-trail.ts`).

A roll shakes them briefly on the roller's side of
the board, then they fly high across the middle, tumbling, and bounce to the
server's values in its center. A tumbling die always stays on its lowest corner, above the
board. A small scoreboard then pops up over the gap
between them with their total (gold for a double) and holds long enough to read
before the pawn sets off. The shake, throw and reveal fit the shared 1.7 s dice budget. Pawns hop one tile per 0.3 s,
stretching in the air and squashing on landing within that hop; they land on every
space they pass, corners included, in its middle, or round whoever stands there
(`passingSpot`). The pawns of the space it leaves close up during the first hop, and
those of the last one make room during the last hop.
Under each landing the space goes down like a piano key (`lot-keys.ts`), with
everything on it: houses, garland, landmark, waiting pawns. It comes back up over the
next two hops, so two or three spaces move at once, and the last one lifts the pawn
back up. The lots stand in a hollow of the board to leave them that room. World Tour and card moves walk the same
clockwise way, past
Start when their route crosses it; a move longer than twelve tiles hops faster and
lower so no walk takes more than 3.6 s, the longest dice walk. Still pieces stand
on each space for the time of a hop (see [Motion and legibility](#motion-and-legibility)). Only state
recovery snaps straight to the result.

## Current illustrated moments

Purchase, development and buyout dialogs use original isometric previews and
selectable stages, without explanatory sentences: the title, city, price, rent
and remaining cash say it. Every level up to the hotel is a card; a level this
player cannot take yet (the staged hotel, or one they cannot afford) stays
visible, greyed out with a padlock, and its reason opens in a small white note
on hover or keyboard focus. Unavailable actions use the same note for cash,
connection, selection and setup requirements; they stay inert when activated. The dialogs
preserve the authoritative decision deadline and submit only the confirmed legal
action. Native dialogs protect keyboard focus; Escape minimizes a choice without
spending money. The minimize button uses a horizontal line; the bottom tab
keeps the decision title and live countdown and restores the selected option.

Inspecting a space opens a portrait card beside a white sheet over the board. It shows the
owner, the rent due there now, and the buyout price or purchase price. A table
gives the cost and rent of every building level, with the current one marked. A
city's festival or monopoly bonus adds its own column. Resorts list their
rent by how many resorts the owner holds. Every figure comes from the shared
engine (`propertyRentAt`, `rentBoost`, `buyoutPrice`), never from UI arithmetic.
A space nobody can buy (`SpaceCard.tsx`) shows its picture from the board, one
line and two or three large figures instead of a paragraph: the championship adds
its ladder of multipliers with the current one lit, Taxes the amount this player
would pay now (`taxDue`), and a Chance space how many good and bad cards the
full deck holds. Add a figure or a picture there before adding a sentence.
The portrait keeps one size and the sheet is as tall as its rule. The card describes only the clicked space;
close it and select another space on the board to inspect that space.
Escape, the close button or a backdrop click closes it; it drops away in 160 ms
while the focus is already back on the board.

The Director has a separate DOM presenter alongside its scene animator.
`ui/Show.tsx` stages every moment that changes the match, on every screen: any drawn card,
what its player then chose (`CardAimed`), a sale for a debt (`SaleConfirmed`), three
doubles in a row and a bankruptcy. It shows one picture, a title of a few words and one
short line, never more: the header already names the player and the card. A band of rays opens across the
window (240 ms), the drawing arrives on a spring, the title is stamped at 300 ms and
its label follows. A bad one drops from above on a red band; a good one is pink
with a single burst of 24 flat confetti; news that does nothing to the players of this
screen stands on a violet one. The reading time runs out along the lip of
the Continue button.
What changes nothing for the others is a note beside the medallion of its player
(`ui/EventNote.tsx`) that leaves the board in view: a purchase out of reach, your own
included, and somebody else's tax.
In a narrow window the board slides a little sideways while the note is there.
A drawn card shows only its title, its picture and one short line; How to
play holds the detailed rules. Card effects land on the board: Earthquake
(`PropertyDowngraded`, 2 s) shakes the hit city, sinks it into dust under a red
ring and raises what still stands; Power Cut flashes a dark ring and leaves the
lot darkened while the power is off; Land Swap rings each city in its new
owner's colour. The game log names the city and its owner.
`CardDrawn` waits for a bounded illustrated reading moment (eight seconds at
normal speed, at least six during automatic catch-up) before the subsequent
effects play. Continue and Escape resolve that moment; state recovery, snapshot
replacement and reconnect cancel it. On a television that moment belongs to the whole
table: Skip on any player's phone, or OK or Back on the remote, closes it there and on every phone,
once it has been on screen for 0.7 seconds. The same goes for the notes and announcements
below (`isRead` in `shared/protocol/read-events.ts`), never for dice, a walk or the wheel. This reading hold uses the existing
decision clock; the engine reserves its full budget before the next decision or
bot action. A `MoneyTransferred` event with reason `Tax` opens a matching
six-second payment moment for every observer: the exact amount is the title, above the
reason, beside the payer's name.
Its hold runs alongside the money animation and ends before the next event.
`CardAimed` and `SaleConfirmed` hold the stage for four seconds with the picture of the
card (`ui/ChoiceNotice.tsx`; a sale borrows the one of Forced Sale, without its seal),
before the board shows the effect. Their words are in `ui/choice-news.ts`.
A `PurchaseUnaffordable` event opens a four-second note with a painted scene in the
players' colours and one sentence; the buyer also reads how much is missing.
`PlayerBankrupt` and three doubles in a row show their scene in a frame on the band. See [CARD_ART.md](CARD_ART.md).
Every piece leaves inside its event's reserved time, in 160 ms at most, so the queue and the
decision clock never wait for an exit.
The starting order opens once the board is drawn, after 2.5 seconds at the latest, and
always ends within the 4.5 seconds the engine reserves for it: a late board shortens
the spin, never the time to read the answer. A television is different: everybody looks at
it and their phones wait, so its wheel opens after 8 seconds at the latest, one second
after the board when that draws slowly, always turns for its 2 seconds, and stays 2 more
from when it has stopped.
Reduced motion keeps a static moment and its instructions, without confetti, turning
rays or a reading clock. Card art is documented in [CARD_ART.md](CARD_ART.md).

While somebody else decides, everyone can follow them. For a forced sale (people
and bots), a World Tour flight, a championship host or a card target (people only),
a bar takes the place of the decision panel: who decides, why, what they still owe
and the space they look at, with its sale price: the latest one still chosen when a
seller selects several. On the board their sellable cities
are outlined and a large pin in their colour stands on that space. The look is an
ephemeral hint (`considering`), sent 90 ms after the selection settles; it is not a
game event and never enters the Director. `PropertySold` then floats the amount over
the lot, sinks its buildings and rings it in the seller's colour.

Short news that needs no reading time (a person taking a bot's place, a championship
starting, moving or ending) slides in as a banner above the board for 4.5 seconds
without blocking the queue (`client/ui/MatchNews.tsx`).

Each player's money sits just outside the track, at every table size: coins
worth 1 000, bundles of ten 5 000 notes, silver bars worth 100 000 and gold bars
worth 500 000. `cash-pile.ts` lists these pieces in one fixed order, pocket money
first, and a pile shows as many of them as its player can pay for. A rich player
therefore always keeps six coins, four bundles and three silver bars, no piece ever
moves, and a pile never shows more than the exact cash, except one coin for the last
few hundred; it is full at about 5.4 M. Seen from the default camera, coins lie in front of the silver and the taller
gold stands behind it. The DOM HUD remains the exact cash display and its coin icon
carries the coins' star. Bundles of notes in the strap of their owner, coins and bars
are three instanced meshes; both metals tint the same bar. A bundle is one shape with one
material: a place in the picture of the note below zero (`NO_NOTE`) marks its strap.

Salary, rent, transfers, purchases, building, buyouts and sales fly a few bundles
along the actual payer/recipient path within `DECISION_TIMING.moneyAnimation`. The
same flight changes the piles: spent pieces leave, the last ones first, as the money
sets off, and earned ones drop into place as it lands. The Director draws both;
outside a flight the piles follow view state. Cancelled timelines cannot hide a
later effect. Salaries and card payments fly to and from a small bank printed on
Start's right-hand side, clear of the pawns' inner quarter, so system money has a
visible home. What a space asks for goes to that space instead: a purchase, a building
or a sale at its lot, the way off the island, the championship, the ticket of a World
Tour and the tax (`cash-transfer.ts`).
At the same time each payer and receiver gets the amount on a tag at their medallion,
and their cash counts to its new value (`ui/useMoneyMoves.ts`); a salary counts when the
pawn crosses Start. A recovered view shows no tag.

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
| UI panels | Motion | spring, `stiffness 400, damping 30` | - |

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
| `PlayerMoved` | one soft wooden knock per tile, as fast as the pawn hops, pitch climbing | everyone |
| `PropertyBought`, `BoughtOut` | till | everyone |
| `PropertyUpgraded` | four quick hammer blows | everyone |
| `PropertySold` | banknote counter | everyone |
| `RentPaid`, `SalaryPaid` | coins, slot machine (as the pawn reaches Start) | the player who earns it |
| `SentToIsland` | splash | everyone |
| World Tour departure | cabin chime, then a plane passing overhead | everyone |
| `ChampionshipChanged` with a host | whistle | everyone |
| `TurnAdvanced` | desk bell | the screen whose turn begins |
| `GameOver` | crowd | everyone |

A city bought with its houses is one purchase: the till alone. Rent paid, taxes,
Chance cards and bankruptcy have no sound yet.

Rules that keep it quiet:

- One main sound at a time. The next one takes over after the current one has been
  heard for 600 ms; only the latest one waits. Nothing interrupts the final crowd.
- Everyone hears the plane of a World Tour to its end (3.1 s, chime included): the
  salary of a flight past Start waits for it, up to 2.5 s. Any other sound that would
  come more than 1.2 s after its moment is dropped instead, as that salary is when
  the flight sets off right before Start.
- A sound whose file is not there yet is skipped, except the plane, which may
  still start within 1.2 s.
- The same action within 1.5 s makes no second sound.
- Knocks are about 13 dB below the dice and stop under any main sound. One that a busy
  page or sound card holds up until the next is left out, by the clock of the sound:
  together they would sound twice as loud.
- A sound gets its level before it starts, never just after: Howler starts it at full
  volume, and a knock is over within 10 ms.
- Other players' actions play at 60% of the volume of one's own.
- Nothing plays while the view catches up, except the plane, and recovery cancels what
  was pending.
- Muting or hiding the tab stops the current sound and everything planned after it.
- A phone in front of a television makes the same sounds as any other device, with its own
  volumes and mute. They follow what the phone tells, so none comes before the television
  has shown what it is about; what the television is already past makes none. Its dice
  land when those of the television do, whatever the graphics of the phone, and at once
  when the television shows still pictures.

Music: one piece in the lobby, a playlist of five in a match, 3 s crossfades between
pieces and 2 s between scenes (not on a television, see below). It steps back behind the
final crowd, and pauses when the tab is hidden or the sound is muted.

It works like a radio: everybody hears the same piece at the same moment, in one match
and from one match to another. `timeline.ts` derives the piece and the place in it from
the time alone, so no message carries it: rounds of the playlist follow each other, each
shuffled by its own number. A pause never holds the music back: whoever returns, reloads or
joins late lands where the others are. After changing a piece or its cut, update
`MUSIC_LENGTHS` in `catalogue.ts`; a test compares it with the files.

- The time is the server's (`net/server-clock.ts`): five pings when a player who hears
  music enters a room. Later, five minutes or more after the last ones, five others ride
  on a message of the room, so they never wake one that sleeps. The quickest answer
  counts. On the home page, before any room, it is the computer's own time.
- `track.ts` downloads a piece whole (1 to 3 MB) and plays it from memory with a bare
  media element, except on an iPhone (see below). Workers Static Assets ignore range requests, so Chromium can only move
  a streamed piece to its start. The Vite dev server accepts them and hides the problem;
  check music changes on the production build. The next piece comes 30 s ahead, and the
  piece before goes on until the new one is there.
- A piece starts silent, finds its place, then fades in. Up to 20 ms away it is left
  alone; up to 250 ms it plays at most 1% faster or slower until it is back; further, it
  fades out for a moment and jumps. A television does none of this.
- Chromium only knows a fifth of a second after a start where its sound is, about 30 ms
  behind what it said first. So a phone in front of a television looks at the place again
  then, and the next jump of that piece takes it into account. Nothing else does: without a
  television to follow, a computer or a phone keeps to the rule above.

A television's own browser is left alone once a piece plays. LG lists
[no speed but 1](https://webostv.developer.lge.com/develop/specifications/streaming-protocol-drm)
and plays one media at a time. On the film of one, the music came back for one second
every five: the second that `track.ts` waits before its first change of speed, then the
time it needs to notice that the place is lost and to look for it again. So there:

- a piece jumps once, to its place, and never changes its speed. The next one starts further
  on by as much as this one was late, 3 s at most: a slower television stays that late. Only
  when the shared time is corrected by more than 3 s does a piece start again, and once at
  most;
- there is no crossfade: a piece leaves in 1 s, gives the player back, and the next one
  starts. That leaves about a second of silence between two pieces;
- four times a second something looks whether the piece moved on. Stopped, frozen for 2 s
  or broken, it gives its file up at once and starts again from memory after half a second,
  then after 1, 2, 4, 8 and 16 s if that keeps happening, then it waits for the next piece.
  Twenty seconds of music clear this count;
- without a connection it asks for the next piece every 15 s, where a computer gives up.

So a television is often late, by another amount for each piece, and is never moved for it.
The phones in front of it go to its place instead:

- `tell-place.ts` runs on the television, reads where its piece is and changes nothing. It
  takes the least late of eight readings, since some browsers update the place in steps, and
  believes it once two such measures in a row are within 25 ms. That takes about a second
  from the first sound. Then it looks again every three seconds;
- it only speaks when the phones expect something else, by more than 30 ms: a piece is on
  time until the television says otherwise. So it is about one message for each piece
  ([PROTOCOL.md](PROTOCOL.md), `music`), and nothing without a phone. After each new
  connection it says its place once, even on time. For one piece, each word after the
  second takes twice the difference: a television whose place cannot be read exactly does
  not correct itself all evening;
- the phone moves its own piece by that much. From 50 ms on it does so in one dip of about
  a quarter of a second, not with nudges that would leave an echo for half a minute. The
  next piece starts on time again, so there is one dip after a change of piece, and none on
  a television that starts on time. The phone dips a second time only when its sound
  stalled as it came back;
- the same goes for whatever else puts that phone more than 80 ms away: its clock was a
  little wrong, or its sound stalled. After two such dips it plays on with nudges, and only
  ten seconds in the right place allow others;
- when the television is muted, hidden or gone, the phone stays where it is until the piece
  ends: music that goes on is better than a jump to be alone on time. One that starts again
  after a stop or a mute says its new place;
- a computer in TV mode finds its own place like any other, so it says nothing.

What a page reads is the clock of the player. The time from there to the loudspeakers, or
to a soundbar, is something it cannot know, so the two may still be heard apart by that.

`television.fixture.ts` is a television for the tests, with one player that loses its sound
the way the filmed one did; `e2e/tv-screen.spec.ts` does the same to a real Chromium. Both
only prove that the page asks nothing of a television that it is known to refuse.

### iPhones and iPads

There every browser is Apple's own engine. It starts a media element only inside a
gesture, one element and one gesture at a time, and ignores its volume, so neither the
next piece, nor a crossfade, nor a slider can work with `track.ts`. `isAppleTouch()` in
`apple-sound.ts` tells these devices (made by Apple, with a touch screen), and only they do
what follows. All the others keep the players above and never load this code.

- **One output.** `apple-sound.ts` opens a single `AudioContext` inside the very first
  gesture, before the rest of the audio code has come, in the two ways WebKit accepts:
  `resume()`, and a silent sound that starts there. Every later gesture, `touchend`
  included, does it again for as long as the page lives. `web-audio.ts` wakes it by
  itself after a call or another application, also one that was there before the game, when
  the page is seen again, and when it says that it runs while its clock stands still. After
  a lock or another tab, an output that says it runs is put to sleep and started again: it
  can be silent all the same (WebKit bug 276687).
- **The music** (`buffer-track.ts`) is decoded into memory and starts by itself, at its
  exact place, with its own level: fades, crossfades and sliders work as elsewhere. It keeps
  the rules of `track.ts` and of the television above: 20 ms are left alone, 1% faster or
  slower brings it back, further than 50 ms beside a television, or 250 ms alone, it starts
  again in one short dip, twice in ten seconds at most. The place is that of the loudspeaker as
  far as the phone tells it (`outputLatency`). After an interruption nothing goes on from
  where it was: it starts where the others are.
- **Memory.** A piece downloads 30 s ahead like everywhere, is decoded 8 s before its
  start, and is let go when it stops or pauses; the file itself is kept, so a pause costs a
  decoding, not a download. Decoded at 32 kHz the pieces take 22 to 72 MB, two of them
  overlap for 11 s, and all the effects take 7 MB.
- **The effects** go through the same output with a few lines of `web-audio.ts` instead of
  Howler: with one output there is one thing to unlock, to wake and to diagnose.
- **Files.** Beside each `.webm` is an `.mp3` made from it by `tools/audio/mp3.ts`, which
  these browsers have always decoded. The `.webm` is asked for only if the MP3 cannot be
  decoded. An MP3 has 35 ms of silence in front of the sound: Chromium takes it out, and
  `mp3.ts` finds out by the length of the result whether the browser did.
- **Silent mode.** With music, the page asks for the `playback` audio session, which is
  heard whatever the ring switch says. With effects alone it asks for `ambient`, which lets
  the player's own music go on and obeys the switch. Muted or hidden, it gives the session
  back and puts the output to sleep. WebKit ignores all this without a word when a
  `Permissions-Policy` header takes the microphone away from the page: never send
  `microphone=()`, or silent mode silences the game again.

Settings, Debug has a Sound part for every device. On an iPhone it is there for a
picture sent by a player who hears nothing:

| Line | What it tells |
| --- | --- |
| Player | the way this device plays, and the version of Safari its browser is made of (its "iOS 18_7" is the same on every newer iPhone) |
| Output | `running` is right; `suspended` waits for a touch; `interrupted`: a call or another application has it |
| Music | the piece, and whether it plays, loads or waits; "not loaded yet" after a touch: the code that plays did not come, see the last error |
| Late by | milliseconds from the place it should have, 20 at most a few seconds after a start; then how far behind the shared clock is the television it goes with |
| Effects | loaded files: all of them a few seconds after the first touch |
| Level sent | with music, -60 to -20 dB: the game does send a sound, look for the fault after it (volume, Bluetooth, silent mode); -100: it sends nothing; `-`: its output does not run, or its clock stands still |
| File | `MP3` or, after a failure, `WebM`, and the silence passed over |
| Audio session | `playback` with music; "unknown here" on an old iPhone, or "playback refused": silent mode silences the game |
| Touches | those that reached the unlock, up to four for each: at 0 after a touch, the page does not get them |
| Last error | what failed last, with the name the browser gave it: `load`, code that did not come; `AudioContext`, no Web Audio (Lockdown Mode); `resume`, the phone does not give its output; `clock`, an output that ran and stood still; a sound, its file |

`e2e/iphone-sound.spec.ts` plays with an imitated iPhone (`e2e/iphone.ts`): it refuses what
WebKit refuses and listens to what reaches the loudspeaker. It is Chromium all the same, so
only a real iPhone proves that one is heard.

### Levels and files

Levels: every file is built at the same loudness, so `mix.ts` is the only place
that decides what stands out. Volumes (music, effects) and the mute are saved with
the other preferences. The audio files load after the first click or key, which
browsers require before any sound anyway. The code alone may come before, with what
`client/preload.ts` prepares for a match, or alone on a phone without a board; muted,
nothing is downloaded.

To add or replace a sound: declare it with its source and licence in
`catalogue.ts` (a second recording mixed in front goes in `OPENINGS`), map it in
`cues.ts`, give its cut in `tools/audio/build.ts`, then run
`node tools/audio/build.ts <folder of originals> <id>` and `node tools/audio/mp3.ts <id>`.
Accept only licences that
allow commercial use and redistribution.

## Performance rules for the scene

- Tiles, houses, coins, and particles are **instanced**. Target < 150 draw calls.
- Never allocate in `useFrame`; keep temp `Vector3`/`Quaternion` objects module-level.
- `frameloop="demand"`: something that moves once calls `invalidate()`, and GSAP's
  `onUpdate` calls `redraw()` from `scene/use-redraw.ts`. GSAP runs before React Three
  Fiber in a refresh, so `invalidate()` from there draws only one refresh in two;
  `redraw()` draws them all, then one more picture, and the board rests again. A
  television keeps one refresh in two for now: `drawsEveryRefresh` in that file decides,
  and `e2e/board-pace.spec.ts` counts. The town's
  ambient life adds a capped 30 fps `invalidate()` loop to every board;
  Low graphics and reduced motion skip it and render only on demand. It never asks for
  a frame while the last one is being drawn, and when frames take over 40 ms it rests
  as long as each one took, so decor uses at most half of a slow computer. A browser test
  that advances a fake clock by minutes saves Low graphics, or each minute
  becomes thousands of software renders.
- The prototype's optional **Low graphics** setting uses DPR 1 and disables live
  shadows and pauses decorative town and selection motion. Without shadows, the clear
  layers that carry them on the table and on a flat center are not mounted: they would
  shade more than half of the screen for nothing. Game-event animations
  remain enabled. High keeps DPR ≤ 1.5 and a 2048² shadow map. Before joining,
  Settings > Video presents Toaster, **Potato PC**, Low and High side by side. During a
  match the same panel is under Pause > Settings > Video. Potato PC
  uses DPR 0.75, no live shadows or ambient motion, and omits the central town,
  cash reserves, beach parasols and corner models. It retains corner labels,
  property buildings, flags, shields, kept cards, dice and pawns.
  It goes without animations: it shows game events in still pictures.
  Switching between these three keeps the Canvas and WebGL context.
- **Toaster**, the tier under Potato PC, has no 3D board: the 2D board below takes its
  place, and the scene is never fetched.
  All four use the same saved personal preference before joining and in a match. See
  [PERFORMANCE.md](PERFORMANCE.md) for the software-rendering comparison and limits.
- A flat thing (a print, a frame, the dots of a die) lies less than a pixel over what
  carries it. The graphics card of a television or a phone can be interrupted in the
  middle of a picture. It then keeps one depth per pixel instead of four, and a flat
  thing painted afterwards turns pale for one picture. So it takes `PRINT`, or lies on a
  `GROUND`, from `scene/layers.ts`: both keep them a whole pixel of depth apart at any
  zoom, and move nothing on screen. Leave nothing close under a `GROUND`. The board is
  painted from the ground up (`PAINT`), after a mesh without size or depth test: the next
  one then tells the card again to compare depths. A computer paints the base last instead
  (`basePaint`): it then never computes what the lots and the lawn hide. It has to be
  strictly nearer to show, or it would come over the seam of its rim. Televisions, phones
  and tablets keep it first. `e2e/interrupted-card.spec.ts` plays such a card in both
  orders.
- The card of a television can also lose all the depth of a picture, between any two
  triangles: the strap of a bundle then shows through the notes, or the shadows on the
  table cover the board. No page is told, so on a television only, everything on the board
  is painted from the back to the front, where the depth changes nothing. Three things
  keep that order. `standing()` in `scene/layers.ts` gives the `renderOrder` of each mesh,
  and `laid()` lets a see-through layer on the ground be painted with the ground, instead
  of after all that is solid. `inPaintersOrder` in `scene/painter.ts` sorts the pieces of
  an instanced mesh, and `BuildingBatch` its buildings. `Painter` has the triangles of
  each mesh put in order by a worker (`painter-worker.ts`), once, for the default side of
  the board; a mesh whose shape already is in order says so with `setSections`. A mesh
  that turns on itself takes `SPINS`. The see-through piece of a player who waits mixes
  its triangles with what is behind them: `onlyWhatShows` leaves out those that never show
  from the default side, and `see-through-order.ts` puts the others in order, except where
  two of them touch, because the picture would change there. The stadium and the airport
  are painted in two parts, because the seats and the glass stand between them. To the eye
  the picture is that of a computer, with as many draw calls (one more on Low graphics)
  and fewer corners to compute.
  **When you add something that stands on the board**, give it its place in `STANDING`.
  The same test cuts the picture of a match at one mesh in four, and says how much of it
  is wrong. Shadows can be cut too, in their own picture: no order helps there.
- On a television, a new texture is handed to the card before the picture (`uploads.ts`),
  and not when a mesh first needs it, in the middle of it.
- Shadows are painted with the materials of `scene/shadow-depth.ts`, one for each kind of
  mesh, which `SceneContent` gives to everything that casts one. With its single
  material, three.js looks the same programs up again ten times and more per picture. A
  shadow with holes in it (`alphaTest`), a displacement map or clipping planes needs a
  material of its own. When three.js is upgraded, check that it still reads
  `customDepthMaterial` the same way.
- Particles: one pooled `InstancedMesh` per particle type, recycled.
- Text in 3D (multiplier badges, floating numbers): drei `<Text>` with a pre-generated
  SDF font, or HTML overlays via drei `<Html>` sparingly (they're DOM nodes).
- Planned quality tiers (auto via `PerformanceMonitor`, override in settings):

| Tier | DPR | Shadows | Bloom | Particles | MSAA/SMAA |
| --- | --- | --- | --- | --- | --- |
| Low | 1 | baked only | off | 30% | off |
| Medium | ≤ 1.5 | contact shadows | selective, half-res | 60% | SMAA |
| High | ≤ 2 | soft shadow map | selective, full-res | 100% | SMAA |

## Motion and legibility

- Everybody sees every animation: they carry information. The game ignores
  `prefers-reduced-motion` and has no setting for it, because many desktops ask for less
  motion without their owner knowing, as GNOME does without a graphics card or over a
  remote connection. Styles never query it (`reduced-motion.test.ts`).
- **Reduced motion** (`getReducedMotion`), here and in the code, means Potato PC and
  Toaster: still decor, camera cuts instead of sweeps, no confetti and still pieces. The
  2D board shown without WebGL has still pieces too. No event is ever over at once:
  `director/stills.ts` shows it picture by picture in the time of its animation, a pawn
  on each space of its way, so the view stays with the rest of the table.
- **The 2D board** (`ui/BoardFallback.tsx`) stands in for the scene on Toaster and
  without WebGL. A space takes its owner's colour whole, with its rent on a white pill,
  its houses or its Hotel on the country's band, and a pin on the frame for a festival,
  the championship, a shield or a power cut. Pawns stand on the lawn against their
  space (`ui/flat-board.ts`), never on a name or an amount, the player in turn in front.
  Their hop from one space to the next is a CSS transition, the one movement kept on that
  board: without it nobody could follow a pawn. `e2e/flat-board.spec.ts` checks that every
  space reads whole at each desktop size, in every language. On a phone a space keeps its
  colour, its buildings and its price, and a tap tells the rest; a tablet keeps the names
  too. `e2e/phone-layout.spec.ts` checks the ring, the pawns and the dice there.
- Every color-coded thing also has an icon or pattern.
- All decisions reachable by keyboard; essential HUD text ≥ 14 px at 1280×720; numbers have
  sufficient contrast over the 3D scene (panel backgrounds, not raw text on the board).
- Validate the whole board, corner HUDs, contextual choices and dismissible tools
  at 1280×720, 1440×900 and 1920×1080, on a phone both ways up and on a 1920×1080
  television. Preserve Potato PC, Toaster and keyboard focus. No frame rate has been
  measured on a real phone or television yet.

## References to study (for feel, not assets)

Business Tour and Modoo Marble / "Let's Get Rich" for pacing and win-condition drama;
Monopoly GO! for money/dice juice; Mario Party for board-camera choreography;
the "Juice it or lose it" talk (Jonasson & Purho) for feedback layering.
