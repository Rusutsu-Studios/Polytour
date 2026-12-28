---
name: Polytour
description: A PC property-board game played like a party game on the sofa, with chunky toy controls around a printed board.
colors:
  nuit: "#2a1a5e"
  nuit-soft: "#5b4d8f"
  sky: "#45bdf5"
  sky-ray: "#5cc8f9"
  sky-soft: "#d9f2ff"
  surface: "#ffffff"
  surface-soft: "#ece7ff"
  surface-deep: "#d5caff"
  violet: "#6b4de6"
  violet-deep: "#4a2fc0"
  yellow: "#ffc928"
  yellow-lip: "#e09600"
  pink: "#ff4f8b"
  pink-deep: "#c4255f"
  mint: "#1fbf8c"
  mint-text: "#0b7a56"
  red: "#e8352e"
  red-text: "#c21f19"
  player-red: "#d4141c"
  player-blue: "#2a5de8"
  player-yellow: "#ffd91a"
  player-green: "#137c46"
  player-mint: "#70e6cf"
  player-black: "#21252d"
  player-orange: "#f7861f"
  player-pink: "#f67ac8"
typography:
  display:
    fontFamily: "Lilita One"
    fontWeight: 400
    letterSpacing: "normal"
  body:
    fontFamily: "Nunito Variable"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: 1.45
rounded:
  tag: "10px"
  control: "16px"
  panel: "26px"
components:
  button-primary:
    backgroundColor: "{colors.yellow}"
    textColor: "{colors.nuit}"
    rounded: "{rounded.control}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.nuit}"
    rounded: "{rounded.control}"
  button-ink:
    backgroundColor: "{colors.violet}"
    textColor: "{colors.surface}"
    rounded: "{rounded.control}"
  plate:
    backgroundColor: "{colors.violet}"
    textColor: "{colors.surface}"
  tag:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.nuit}"
    rounded: "{rounded.tag}"
---

## Overview

**The board is the game, and the interface is the box of toys around it.** The
board fills the screen of a PC or a television on a sunburst sky. Everything the player touches is a
thick, bright piece that looks good to press, and the big events of a match take
the whole window like a television show.

Two layers, two voices:

- **Around the board**, pieces are compact, stay at the edges and never cover a
  price that matters for the current choice.
- **In front of the board**, a moment (who starts, your card, your tax, the podium)
  is large, tilted and short. The same event for somebody else is a small note beside
  them, and the board stays in view.

On 2 October 2026 the user asked for the familiar tabletop orientation: the board starts on the right and play goes left. The camera now looks at the board from its Start corner, which sits at the front of the screen; a pawn leaving Start walks left toward the island, then on to the festival at the back and the world tour on the right. Play is clockwise on screen, as the rules have always described it. Lots follow classic proportions: four large corner squares and seven deeper, narrower lots per side, each printed in three parts: the city ground with its buildings and a small city name, a strip with a large price, then a pale pavement where the pawns stand. Beaches are the exception: one piece of sand from the sea to the edge, with the price on the sand and the pawns in front of it.

## Interface

**Every control is a chunky toy piece.** A thick night-violet outline, a flat
bright fill and a solid lip drawn inside the outline, which flattens as the piece
sinks under a press. There is no blurred shadow, glow, glass or gradient surface.

- **Tokens** live in `src/client/styles/tokens.css`: colours, type scale, line
  widths, radii, lips, motion, layers and the interface zoom. A stylesheet uses the
  token when one exists.
- **Primitives** live in `src/client/styles/controls.css`:

  | Class | Use |
  | --- | --- |
  | `.button` with `.primary`, `.secondary`, `.ink` or `.quiet` | Actions |
  | `.text-button`, `.icon-button` | Small labelled action, single icon |
  | `.toy-switch`, `.toy-slider`, `.toy-segments`, fields | Settings |
  | `.toy-tag` | A label of one or two words |
  | `.toy-plate` | The violet head of a large sheet: title, note, close |

  A variant only sets `--fill`, `--hover`, `--lip`, `--on`, `--depth` and
  `--icon-tone`; the shared rules draw every state.
- **A piece that moves keeps its ground.** Hovered and pressed pieces travel a few
  pixels, so an invisible `::after` keeps the area they stood on. Without it a piece
  flickers under a still pointer. Add new moving pieces to that rule, and set
  `--moves` when they travel more than 4 px.
- **One stylesheet per component**, imported by it. Views live in `src/client/ui/`,
  and `App.tsx` only chooses which one is on screen.
- **Icons** (`Icon.tsx`) are filled shapes in the text colour with a small part in
  `--icon-tone`, never a line around a body. Only arrows, crosses and other signs that
  are lines by nature are drawn as lines.
**How a piece is finished.** One set of rules, so every line looks drawn by the
same hand. Judge it at a device pixel ratio of 1, enlarged without smoothing.

- **Three weights.** `--outline-l` (4 px) goes round a piece that holds other pieces,
  `--outline` (3 px) round a piece, `--outline-s` (2 px) round what lies on a piece.
  Never thinner than 2 px, and never pale where the line closes a shape.
- **Closed lines.** Every part of a piece is outlined on all its sides, or shares one
  divider as thick as the line it runs into. A picture's part is a `.bay`: its divider
  is a real border. Never draw a line with a gradient: it is not smoothed once turned.
- **Lines never lie on lines.** Two pieces leave a clear gap, or one overlaps the other
  by 8 px or more. A picture keeps `--air` (8 px) from the sides and foot of its frame
  and is clipped by it. It stays inside, or stands out over the top edge by 10 px or more.
- **What leans.** Only tags, ribbons, tickets, printed pictures and moments, by 1 to 5
  degrees. A box with a line inside it, or with text to read, is straight.
- **Buttons belong to their piece**: inside its outline, lined up with its text.
- **Lips** are the darker tone of the piece's own colour, never the outline's.
- **Printed pictures** share one frame, `.print`: line, white paper, line, lip.
  **Bubbles** share one point, `.pointed`, which continues their outline.
- **Pictures stay smooth when small.** Give an SVG `<image>` its whole size and let the
  view cut it: a picture cropped with `slice` or `object-fit: cover` loses its smoothing.
  What becomes a knot of lines when small, like the fan of cards, shows one part alone.
- **Large lettering** is lined by `.stroked`, a ring of copies: a text stroke grows spikes.
  A title or a name also carries its text in `data-lettering`, which fills the scraps of
  background the ring leaves inside a C or an O.

Later on 2 October 2026 the user found the middle of the board empty and asked
for a living center that builds up during the match, like the familiar mobile
and console property games, while staying readable. The lawn becomes a small
town: a paved plaza where the dice land, a roundabout, four avenues to the
corners, and facing each side one street of six plots, one per city or resort
of that side. An unsold plot stays an empty outline in its country's color, with
no tree; a bought one shows the lot's own level (flag, house, town house, block,
hotel tower, landmark with a gold spire) under the owner's color. A crane works
beside a plot while the Director plays its construction. Cars, a big wheel, a
carousel, a sailing pond, a helicopter and four fountains add ambient motion.
Nothing in the town may hide a pawn, a lot or a die at rest;
layout tests project every town envelope through the camera to prove it.

One small reserve per player, of star-stamped gold coins, notes in owner-coloured straps,
silver bars and gold bars, sits outside the board track; quantities are illustrative and
capped, while the figures on screen remain exact.

On 23 December 2026 the user found the middle too busy for a property board game,
which traditionally has nothing in 3D there, and asked for flat alternatives
chosen on the home page. Four flat prints join it: Classic (an ivory sheet with the
game's name around the dice), Map (a simple world map with the board's countries on
one dotted route), Mat (a plain dark mat with a circle for the dice) and Sky (white
clouds). A flat print has flat inks
only: no object, no relief, no grain, no drawn shading. Its middle never carries
a rule, a price or an ownership mark. The same day the user also chose the open lawn
as a middle: Garden, mown grass with a chalk ring round the dice, stepping stones to
the corners, flowers and eight low trees that never hide a lot or a pawn. The picker
is a row of six cards under the home board, its caption before them on the sky, and one
row of the Video settings. Each
card is a picture of the real board with that middle, never a symbol of it. It changes
this player's screen only.

On 24 December 2026 the user made the Garden the default and put the 3D town second,
before Classic, Map, Mat and Sky: the town is lively, but somebody who has never played
gets lost in it. The board of the home page also lives like the one of a real match, and
so do the ones of the lobby and of an invitation. It stays empty: the pawns wait on
Start, and no game plays by itself. A dialog over it holds the life still.

The thick outer side of the board carries the game's logo and the studio's name,
which alternate, so every view shows one of each. Both use the same heavy, widely
spaced letters at the same size: the studio's name runs over most of its side and ends
with a ringed R, the logo starts with its four squares. They are printed in pale ink that
lets the mauve edge show through, quieter than anything on the lots, so they stay out of
the way of the game.

## Colors

| Colour | Role |
| --- | --- |
| Nuit | Every outline and all text on light pieces. There is no black |
| Sky, sky ray | The sunburst behind the board, the home, the lobby and the 404 |
| White, lavender | Pieces that carry content, and their lips |
| Violet | Heads of sheets, the tool bar, the decision tray, plain moments |
| Yellow | The action. One yellow button per screen; also the selected option |
| Pink | A count that waits, a victory call, a good card |
| Mint | A gain, an accepted vote, a switch that is on |
| Red | A loss, a debt, an error, leaving, a bad card |

`-text` variants (`--mint-text`, `--red-text`) are the darker tones for words and
for plates that carry white text; the bright tone is for shapes. White on pink is
for 22 px and larger.

**The Identity Rule.** Players are told apart by colour only (user decision,
3 October 2026). Pawns, roofs, flags, rents, corner HUDs, podium steps and the
inspector use the player's colour, from `PLAYER_COLORS`; no circle, diamond,
triangle or square symbol appears anywhere. Names accompany colours wherever text
refers to a player, and no two players at a table have the same piece.

**The Piece Rule.** A player is a piece of a classic board game, never a little man (user
decision, 24 December 2026: the faces under hats were creepy). Twelve pieces are lacquered
in the player's colour with gold trims, copper for yellow. A thing has no eyes and no
mouth; an animal has two small black beads. A mood is a movement, never a grimace.

**On the board**, each country paves its cities its own way, in its own colour: a
lawn, flagstones, a wave mosaic, concrete slabs, crazy paving, slate, a timber deck.
Stones vary slightly in tone and their joints stay a little deeper than the stones,
so a pavement never competes with names and prices. Look-alike colours sit on
different sides of the board, and yellow stays away from the beaches' sand. Price
strips and special squares are smooth and light.

## Typography

- **Lilita One** writes titles, names, amounts and buttons, in normal case with no
  letter spacing. It has no tabular figures, so an amount or a clock that changes
  goes through `Digits`, one cell per figure.
- **Nunito** writes the rest: 15 px or more at 1440x900, never under 13 px.
- Both are bundled with the app. See [docs/TECH_STACK.md](docs/TECH_STACK.md).
- Titles of moments, plates and the pause menu carry a thick nuit line
  (`.stroked`), so they read on any colour. Nothing else is stroked.
- A name can be 24 characters long and an amount can reach 12 345 000. The title of
  a moment shrinks with its longest word instead of breaking it.
- Board lettering is part of the track. Prices use the compact printed form (350K,
  1,2M); the corner names are white with a dark outline. A small perspective label is
  never the only way to understand a choice.

## Layout

Three kinds of screens, one box of toys: the same pieces, colours and figurines, laid out
for how each screen is held and looked at. A required action never needs page scrolling
on any of them.

| Screen | What leads | Reached with |
| --- | --- | --- |
| PC | The board, players in the corners, the choice at the lower centre | A mouse and keyboard |
| Phone, whole game | The board and the current choice | A thumb: targets of at least 44 px, clear of the notch and the home bar |
| Phone in front of a television | The player's own choice, cash and affairs, without a board | A thumb, often without looking |
| Television | The board and what happens to everybody, read from a sofa | Nothing, or four arrows and OK |

On a PC, validate 1280x720 as the minimum, 1440x900 and 1920x1080 as the main targets,
and check 2560x1440 and 3840x2160. The rest of this section describes that layout.
Check a phone both ways up and a television at 1920x1080. What a phone in the hand
says to its player, the television does not repeat; what the table must see is never on
one phone only.

**Two ways to scale**, never mixed in one element:

- Pieces and sheets are in pixels and grow with `--ui-zoom` (pieces around the
  board with `--hud-zoom`) on 1440p and 4K screens. Inside them, use `--uvw` and
  `--uvh` instead of viewport units.
- Moments and the end of the match are posters: everything is in `em` from
  `--stage`, which follows the window. They redefine the outline widths in the same
  unit, so the whole poster keeps its proportions.

**Match frame.** Players sit in the corners as round medallions: the ring is their
colour, then their turn clock, and a bubble says whose turn it is. The figurine
inside reacts: sad in debt, dizzy when bankrupt. The name is a ribbon, the cash a
capsule, and status and held cards are tags hanging from it. Right seats mirror
left seats. One piece at the top centre holds the match clock with the tools on both
sides. The current action stands at the bottom centre, under the Start corner.

From five players on, two sets share a corner, a little smaller: the bubble then follows
the name, like the word that says somebody is away, and what a player wins or loses
lands on their own row. Nothing of a set may cover the board, a pile of money, the tray
or the other set. While a note speaks about the outer player of a corner, the two
change places, so it always hangs in the sky beside the board.

"You" names one person: it stands on your set and under your pawn only when you are
alone on this screen. Players who share a screen all read "This PC". Under the pawn, the
word leaves the name and the price of the space readable; it goes over the head on
Start, where no price stands behind it, when somebody waits in front. It leaves while
you choose spaces on the board: their names and their price tags need the place.

**The top bar and the board share the height.** Tags about the match (the championship,
the round, a pause, a lost connection) hang from the two ends of the bar, never from its
middle, where the stadium stands. "Are you still there?" stands at the lower centre,
where choices go. During a choice of your own it is a yellow tag beside the title of the
tray, clear of the money and of the spaces to choose, and at the end of the bar over the
roll button.
Why a player rolls again hangs on the left end of the
roll button, never above it, where the Start corner stands.

**Board framing.** A fixed isometric orthographic camera looks from the Start
corner, which sits at the front of the screen; play leaves it to the left, clockwise
(user decision, 2 October 2026). All four corners stay visible, and the board takes all
the height left between the clock and the roll button, at every size of the interface. The WebGL canvases never zoom.

**The home** is one white console with a violet plate, beside the board, with a
single large Play button. The header, the board, the six middles and the footer each
have their own room, down to a 1366 by 650 window, and the page does not scroll.
For a player who closed the tab of a game or quit a running match, a white strip stands on
the console in place of the four pieces: what waits, the room code, their name, one violet
button and a small cross to give the seat up. Nothing else on the page moves when it
arrives, and Play keeps the only yellow.
**The lobby** shows characters as cards side by side, the
room code as a ticket to copy, and the start button always in view. Each card is lit
behind its figurine, so a figurine stands out on its own colour. The lock stands beside
the code it guards. Eight cards, the start button and every line of the page fit a
1366 by 650 window without scrolling.

**A place to take** is the same character card lying down: the figurine on its lit
colour, then the name, the cash, the properties and who holds the place. The leader
gives places away by picking a piece.

The board has a two-tone physical edge and slightly raised lot faces. Each lot is printed in three parts, as on the reference boards (issues #57 and #38); only beaches are a single piece of sand. The city ground takes the end nearest the top of the screen (the inner end on the two front sides, the outer end on the two back sides): small original buildings stand at its top and the city name sits below them. The price strip comes next and shows only the amount: the purchase price in ink, or once the lot is sold the rent in the owner's color. A crisp dark seam and the strip's lit edge separate the two. The end nearest the bottom of the screen is a pale pavement, the same on every lot and never in an owner's color, so any pawn stands out on it. Under a walking pawn each space goes down a little and comes back up behind it, like the keys of a piano, with all that stands on it. No other label repeats ownership or development, because the buildings already show both. Buildings never hide the name or the amount below them. Pawns stand on that pavement, in front of the price, and hop from one to the next; on the corners they stand on the free inner quarter, beside the landmark. No road runs inside the lots: the lawn reaches them, and the board uses the room. Only the player in turn, and anyone who must decide during that turn, is a solid figure; the others wait as see-through figures, evenly from hat to base and without an outline, a little lighter where they hide a name or a price, so the rent behind them stays readable and the pawn that matters is found at once. The house of each country, one famous building per city on a base in its owner's color and, in older rooms, a restrained landmark distinguish development without tall towers. Every object appears once: a beach has one parasol, a town plot one coloured outline, and no tree stands in front of the town's near streets. Reduce vegetation and corner scenery to recognizable small silhouettes: a palm island, an open-air festival arena and an airport with its tower and airliner. Start is printed flat, with a checkered line, an arrow toward the first lot and the room's salary, so nothing tall stands at the front of the board. The center is a low town around a paved plaza that stays available to the dice, which take the roller's color. The strips of grass around it carry a few low trees and flower beds and are otherwise left open. The dice total appears on a small scoreboard above the gap between the dice, clear of both however the player turns or tilts the board. The logo and the studio's name are printed on the thick outer side of the board, never on the lawn. Town heights follow a visibility rule: an object may be no taller than its distance to the lawn edge behind it, so the back lots and pawns always stay in view; the tallest town building (0.75 units) stands lower than a die's top face. Lot buildings remain the authoritative development display; the town plots echo them.

## Decisions

A decision is the player's hand: a violet tray (`Tray.css`) rises from the bottom,
between the two bottom players, and the board stays in sight above it under a light
scrim. A white title piece carries the picture, which may stand out over its top edge,
the name, what multiplies the rent, and the accounts on the stub of a ticket.

**The space being decided is always in view.** The tray takes at most 45 % of a
1280x720 window and 46 % of a larger one, ribbon included. A space it would cover
makes the whole board slide up, just enough (`useBoardFocus`); the camera never moves,
so the player's own framing is kept. The scrim is lifted around the space, and a
yellow marker names it. During a sale the bar covers no price tag, even at
1366x650: in such a window the gauge of the debt stands beside the name, and the strip is
a line shorter. Under 800 px of height the title piece loses its drawing when
the cards below already show it. An amount already on the button is never repeated, so
the accounts are the same from one city to the next. On a level card the lot stands
whole above its price.

- Building levels, ways off the island and rent cards are physical cards to pick, at
  least 150 px wide at 1440x900 for the levels. They stand straight, with their picture
  in a bay on the left, or at the top from four cards on. The chosen one is lifted and
  yellow with a mint check. A level out of reach stays visible, grey with a padlock, and its
  reason opens on hover or keyboard focus.
- The single yellow button repeats what it does and its price on a tag
  (`PriceLabel`). Price, projected rent and remaining cash come from shared engine
  helpers, never from interface arithmetic.
- The tray names the real decision-maker from `pending.seat`, including debts settled
  outside a turn.
- Escape or the minus button puts a decision aside without sending an action. It
  becomes one button with its drawing, its title and its clock.
- While the room has not answered yet, every action that would be lost is unavailable
  at once, but nothing changes to the eye for 200 ms. A longer wait is explained like
  any other reason (`ActionButton`, `waiting`).
- An opponent's turn leaves the bottom of the screen empty.

**The No Outline Rule.** Nothing on the board has a line drawn around it. The scenery has flat colors in three shades. The players' pieces are glossy lacquer with gold trims, and the buildings are painted wood in the same light: matte walls, satin roofs, a few gold lines, soft shadows in their doorways. A piece always shines more than the house behind it. Dark lines are out for all: they made the small buildings heavy and the board noisy. This holds for hotels, houses, pawns, corner landmarks and every picture of them in the interface. Shapes stand apart by color, shade and shadow. Waiting pawns have none either: the board shows through them, and more of it where they stand before something to read.

Palms, trees and parasols keep simple low-poly geometry in flat shades. Buildings carry fine details, windows, balconies, battlements, but their large shapes and the owner's color alone must tell them apart at their real size. Building levels must remain distinguishable; a festival city hangs a garland of vivid pennants between two masts along its plot, which reads well from the board's angle; a championship host adds two searchlights. No multiplier floats over the board: the inspector shows it. Ownership flags carry the player's color.

**Choosing on the board.** Travel, championship, card targets and forced sales leave
the board lit and use a low strip of the same tray: what the picked space means, a
list for the keyboard that says how many spaces can be picked, then the confirmation. Properties for sale carry shop tags
whose hole takes the check mark, and a gauge shows how much of the debt the sale
covers. Once the debt is paid the ribbon says so and the big button plays on: selling more is
a small quiet button, shown only with the city it would sell. A tag hangs at the foot of its lot, however the board is turned, so the name, the
rent and the tag are read together and no money is hidden; beside the top corner, where
feet nearly touch, it stands at the other end.

**City card.** A portrait stands at the left of a white sheet: a frame in the
country's colour, one closed card in it with the drawing at the top, the name on a ribbon
across the divider and the one figure that matters, green when it is yours and red when you pay it. The sheet lists
every level with its drawing and raises the current one in yellow. Special spaces use
the same portrait beside their rule.

## Moments

What happens to you is a show (`Show.tsx`), never a small dialog. A tilted band of
rays opens across the window, a large drawing breaks out of it on the left, and the
title is stamped at an angle on the right, with one white label under it and Continue.
The band is as tall as its words need.

| Tone | Colours | Drawing | Used for |
| --- | --- | --- | --- |
| Good | Pink band, yellow title, one burst of 24 flat paper confetti | Pops in | Good cards |
| Bad | Red band leaning the other way, white title | Drops from above, heavier | Bad cards, tax |
| Plain | Violet band, white title | Pops in | Who starts, a purchase out of reach |

**Somebody else's card, tax or refusal is a note** (`EventNote.tsx`) pointing at their
medallion: the band in small, in the same colours, with the same drawing and one
sentence about that player. The way on is the yellow end of the label, as tall as it.
It takes no focus, covers no space and no money, and lasts as long as the band would.
Where the sky beside the board is short, as in every window under 1530 px wide, or more
than four sets share it, the same pieces stand one above the other: a ticket, with the
way on as its foot. In a window close to
square the board steps aside by what the ticket lacks, then comes back. A card that lands on you, such as a birthday you pay for or an earthquake
that can only strike your city, is your event: it takes the stage, in the colour it has
for you, and says what it does to you (`card-news.ts`). On a shared screen, both apply
to every player of that screen. A spectator only ever sees notes.

- **Who starts** is a toy wheel with one medallion per seat, names on ribbons in the
  corners where the players sit; the place in the order lands on the end of each
  ribbon. The answer is stamped in the place of the question, over the order of play in
  medallions. It opens once the board is drawn, gives the
  time that took back from its spin, and closes by itself: nothing on it can leave a
  player waiting.
- **A card** is the same drawn card everywhere (`DrawnCard.tsx`): on the stage, in the
  help and in a hand. Its painted subjects sit on a flat colour (`CardArt.tsx`); see
  [docs/CARD_ART.md](docs/CARD_ART.md).
- **A tax** is stamped as its amount, the figure being the news, with the reason on the
  label and the painted tax card beside it.
- **A purchase out of reach**, **a bankruptcy** and **three doubles in a row** show a
  painted scene in a frame (`NoticePicture.tsx`), its clothes in the players' colours.
  The last two concern everybody, so everybody gets the band; the bankruptcy that ends
  the match is told by the podium instead.
- **The podium** keeps three steps at a big table, with everyone in the standings, and
  the painted cup beside it wears a ribbon in the winner's colour (`VictoryArt.tsx`).
- The reading time runs out along the lip of the Continue button. Cards hold for
  8 seconds, taxes for 6 and a purchase out of reach for 4; Continue and Escape end a
  hold. The Director shows a moment before the choice that follows it.
- **Money** hangs on the medallion it leaves or reaches: a large leaning tag, red for a
  payment and green for a gain, while the bills fly. At a big table it is smaller and
  covers only the tags of its own player. The capsule counts at the same time and stops
  before the next decision or moment opens.
- Pieces act: `PawnPortrait` takes a `mood` (calm, joy, sad, shock, asleep, dizzy) and
  hops, leans, jolts, lies down or sways.

The pause icon opens a compact menu with Continue, Settings and Leave. A solo match pauses immediately; closing the menu or continuing resumes it. On a phone in front of a television, which has no toolbar for it, the menu also mutes the sound, opposite its close button, and its settings open on Audio. Multiplayer keeps running until every human agrees to a request in this menu. The vote names each human and their answer, including people sharing a screen, and expires after 30 seconds. One request is allowed per room every five minutes. An accepted pause freezes turns and clocks, and Resume game is available to any human; dismissing the multiplayer menu keeps the match paused with a toolbar status that reopens it. A match that everybody left pauses by itself: whoever comes back finds the menu open, with a line that says why. Personal settings share one panel between the lobby gear and the pause subpage. The settings sheet keeps one size: a rail lists the categories with an icon each and holds the language, and the page beside it scrolls. Each setting is one row, its name on the left and its control on the right: a segmented choice, a switch or a slider. Video contains graphics, the middle of the board, persisted board size, the view lock, default view and fullscreen, and fits without scrolling. Accessibility holds streamer mode and offers System, On and Off for reduced motion. One versioned browser preference record migrates the previous language, graphics and motion choices, and synchronizes open tabs. A category appears only once it has something to set. Audio holds the mute switch, one volume for the music and one for the sound effects, and the credits. Debug is always available. Only while it is open does the app measure the HTTP round trip to a same-origin static Cloudflare asset, every five seconds while visible and online. Debug shows the host and Cloudflare entry point (code, location and region). In development or with ?debug, a tiny bottom-right indicator such as `AMS · 42 ms` shares this stream and keeps refreshing outside Debug. Local execution and unavailable entry-point metadata are explicit. The separate sliders icon displays the fixed room rules; the invitation icon displays the room code.

The expanded Debug sheet keeps actual transport measurements separate: static Cloudflare HTTP and room WebSocket round trips. Connected players' ingress POPs and regions converge toward one GameRoom containing SQLite. Jurisdiction and physical DO host/DC placeholder rows are omitted, and no precise Worker-to-DO latency is inferred from subtracting these different measurements. A small timestamped RTT chart breaks gaps and includes readable summary values; room-diagnostic traffic stops as soon as the view closes or becomes hidden. The static HUD probe continues while the visible match is connected and its indicator is on screen (development or ?debug).

## End of the match

The podium replaces the board with a yellow sunburst. The winner's name is the
largest title of the game, with the reason in one line. Each player stands on a step
in their colour, with their fortune on it; the winner is larger and holds the cup.
Steps and list follow the server's order, which has no ties: equal fortunes are
separated by the rules, and bankrupt players stand in the order they went out, dizzy.
The winner leads even when another player is richer. The match clock is gone, and the
top piece keeps only the tools that still answer something: sound, room, help, menu.

The white sheet on the right gives the detail (cash, properties, total) and the two
actions. Over it, in the corner where a window is folded away, stand the game log and
"Show the board".

The podium then folds into a small white strip under the finished board: the piece of
the winner, how they won, and one button back. The spaces that won wear the yellow
frame of whatever is chosen and glow in the winner's colour, while the others step back a
little, less than for a choice, since the whole board is there to be looked at. A match
won because everybody else went bankrupt, or on the clock, lights nothing.

## Menus and tools

- **Pause** is a violet plate with the players' pieces standing on its edge. They lie down
  while the match is paused. Leaving turns the plate red, your own piece sad, and makes
  staying the yellow action. A vote shows each human in a medallion with their answer,
  which takes the place of the players above the plate.
- **Settings** is one sheet of one size: a lavender rail lists the categories and
  holds the language, and the page beside it scrolls. Each setting is one row, its
  icon and name on the left and its control on the right. Graphics are picture cards
  that show what each quality draws. Video fits without scrolling. A category appears
  only once it has something to set.
- **How to play** is an open rule book: four illustrated rules on the left, the deck
  on the right, each page scrolling on its own. A card picked up shows its full effect
  on a white sheet.
- **What's new** puts each version on a tag that stays beside its notes.
- **Drawers**: journal, dice and room open under a violet cover that keeps the title
  and the close button in view. The journal is a spiral notebook over your own
  corner; the dice panel draws the last roll; the room panel puts the door on the left
  and the people on the right.
- **Messages.** An error is a red piece at the right edge, clear of the board, with its
  way out as a button. On the home it is a bubble pointing at the field it is about, the
  name or the room code. A lost connection hangs as a tag from the end of the top bar. A reason
  why something is unavailable is a small white note with a coloured title.
- **Waiting** shows two hopping dice where the board will be. **404** is a roundabout
  between two fours. Without WebGL, the board becomes a flat ring of spaces with the
  same colours, prices and pawns.

Tools stay closed until asked, close with Escape and give the focus back to the button
that opened them. A choice on the board and a moment never take the focus from an open
pause menu.

**The keyboard never loses its place.** The current action follows the board in the tab
order. When what held the focus goes away, a player who uses the keyboard finds it on
the next answer (the roll button, the strip, a decision put aside), or on the empty
place where that answer will come (`keyboard-focus.ts`). A player who uses the mouse
never sees the focus move.

**High contrast** (forced colours) drops the fills. Outlines keep every piece visible,
and the block at the end of `base.css` gives each chosen option, open tool and switch
the system's own selection colour. A new selected state goes in that block.

## Pictures

**The night-violet outline belongs to the interface, never to a picture.** It draws
buttons, cards, frames and medallions. What they hold is painted or photographed, without
that line. They come from two places:

- **Painted scenes and subjects** (`cards`, `notice`, `held` and `victory`), generated
  once and shipped as WebP: Chance cards, taxes, the rules, purchases out of reach,
  doubles, bankruptcy and the cup of the winner. `docs/CARD_ART.md` holds their recipe.
- **The board's own models**: a lot (`CityIllustration`) is rendered in the browser from
  the 3D scene, on its own printed ground; the special spaces (`SpaceArt`) are renders of
  the same models, saved as WebP.

The players' pieces (`PawnPortrait`) are photographs of the very sculptures that stand on
the board, one for each colour. `tools/pawns` makes both.

One picture is large and alone at each moment. The coloured ground of a card or a block
shows before its picture arrives. Dice, coins and price tags are small enough to be
drawn; a paler or darker side gives them their thickness, not a contour.

## The board

- **Track.** A two-tone edge and slightly raised lots. Each lot is printed in three
  parts: the city ground with its buildings and a small name, a strip with a large
  price, which becomes the rent in the owner's colour once sold, then a pale pavement.
  A beach is one piece of sand. No other label repeats ownership or development. A
  Surprise space is a hand of three painted cards under a yellow question mark, flat on
  the concrete like the tax form.
- **Buildings** never hide the name or the amount below them. A flag on bare land, one to
  three houses of the country's own kind, then a famous building of that city as its
  Hotel distinguish the levels without tall towers.
- **Pawns** stand on the pavement in front of the price, and on the free inner quarter of
  the corners. No road runs inside the lots.
- **Corners** are recognizable silhouettes: a palm island, a festival arena, an airport.
  Start is printed flat, so nothing tall stands at the front.
- **Centre.** A mown garden with a chalk ring where the dice land, unless the player
  prefers the small town that builds up with the match or a flat print. An object is no
  taller than its distance to the lawn edge behind it, so pawns, lots and the dice always
  stay in view; layout tests prove it.
- **Money.** A reserve of banknotes lies beside the board edge nearest each HUD. It is
  illustrative and capped; the HUD is exact.
- A festival city hangs a garland between two masts; a championship host adds two
  searchlights. The inspector shows the multiplier.

React Three Fiber and Three.js draw the scene, GSAP choreographs it, and Motion moves
the DOM. See [docs/ANIMATION.md](docs/ANIMATION.md).

## Motion

Controls answer in 120 to 320 ms. A moment lands in under 900 ms: the band opens, the
drawing arrives, the title is stamped, its label follows. `--ease-out` is for travel
and `--ease-spring` for arrivals.

**What arrives over the board also leaves.** Trays and city cards drop, bands fold and
notes shrink back in 120 to 160 ms, with the `leave-` animations of their stylesheet
(`useLeaving`); drawers fade in 200 ms. Sheets that stop the view (settings, help,
pause) close at once. A leaving piece is only a picture: its dialog is closed, its
focus and its clicks already belong to what comes next, and it leaves inside the time
its event reserved. If the same decision comes back meanwhile, the piece is taken back
as it was.

`data-reduced-motion` on the root zeroes the shared durations and stops loops,
confetti, rays, exits and the reading clock; turn clocks keep real time. It follows the
System, On or Off answer in Accessibility, so a stylesheet never asks the media query
itself.

## Words

French is the default; English, German, Spanish and Italian are complete, and a label
leaves room for the longest of them ([LANGUAGES.md](docs/LANGUAGES.md)). Buttons name the real action. A dialog
never repeats its title or its figures in a sentence. A complete country is a
**monopole** in French and a monopoly in English. Explain the server's fresh
random draws honestly, and never suggest a public proof for them; saved drand rooms
keep their own explanation and export.

An event says "you" only to the one player it happens to. For everybody else, and on a
shared screen, the sentence names the player.

## Do's and Don'ts

- Do keep the whole board dominant at every desktop size and on a television.
- Do keep the corner players and the required action visible together.
- Do keep one yellow action per screen.
- Do support two to eight players; nothing assumes four.
- Do preserve mouse, keyboard and touch access, distinct player colours and reduced motion.
- Do use original drawings and the confirmed France-to-world geography.
- Don't write in uppercase with letter spacing, and don't put a pill on everything.
- Don't use blurred shadows, glows, glass, gradient text or a coloured left stripe.
- Don't nest a card in a card, or repeat identical icon, title and text tiles.
- Don't rebuild the match as a dashboard, permanent sidebar or scrolling panel stack.
- Don't claim new tests or frame rates, on a PC, a phone or a television, passed before measured evidence exists.
- Don't mutate rules, money, ownership, turn order or dice in rendering code.
