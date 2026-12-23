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
  player-red: "#be3d24"
  player-blue: "#236cce"
  player-violet: "#8151b5"
  player-green: "#26764c"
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
board fills the PC viewport on a sunburst sky. Everything the player touches is a
thick, bright piece that looks good to press, and the big events of a match take
the whole window like a television show.

Two layers, two voices:

- **Around the board**, pieces are compact, stay at the edges and never cover a
  price that matters for the current choice.
- **In front of the board**, a moment (who starts, your card, your tax, the podium)
  is large, tilted and short. The same event for somebody else is a small note beside
  them, and the board stays in view.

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
  `--moves` when they travel more than 4 px, or `--sways` when they turn.
- **One stylesheet per component**, imported by it. Views live in `src/client/ui/`,
  and `App.tsx` only chooses which one is on screen.
- **Icons** (`Icon.tsx`) are outlined in the text colour around a body in
  `--icon-tone`.
- Tags, name ribbons, tickets and moments lean by 1 to 4 degrees. Text to read
  stays straight.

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
refers to a player, and each seat's figurine keeps its own hat.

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
- Titles of moments, plates and the pause menu carry a thick nuit stroke
  (`paint-order: stroke fill`), so they read on any colour. Nothing else is stroked.
- A name can be 24 characters long and an amount can reach 12 345 000. The title of
  a moment shrinks with its longest word instead of breaking it.
- Board lettering is part of the track. Prices use the compact printed form (350K,
  1,2M); the corner names are white with a dark outline. A small perspective label is
  never the only way to understand a choice.

## Layout

PC browser play with a mouse and keyboard is the priority. Validate 1280x720 as
the minimum, 1440x900 and 1920x1080 as the main targets, and check 2560x1440 and
3840x2160. A required action never needs page scrolling. Mobile is best effort: the
same pieces stack on a narrow window without a layout of their own.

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

**Board framing.** A fixed isometric orthographic camera looks from the Start
corner, which sits at the front of the screen; play leaves it to the left, clockwise
(user decision, 2 October 2026). All four corners stay visible, and the framing
reserves the zoomed bands of the interface. The WebGL canvases never zoom.

**The home** is one white console with a violet plate, beside the board, with a
single large Play button. **The lobby** shows characters as cards side by side, the
room code as a ticket to copy, and the start button always in view.

## Decisions

A decision is the player's hand: a violet tray (`Tray.css`) rises from the bottom,
between the two bottom players, and the board stays in sight above it under a light
scrim. A white title piece carries the drawing, which stands out over its top edge,
the name, what multiplies the rent, and the accounts on the stub of a ticket.

**The space being decided is always in view.** The tray takes at most 45 % of a
1280x720 window and 46 % of a larger one, ribbon included. A space it would cover
makes the whole board slide up, just enough (`useBoardFocus`); the camera never moves,
so the player's own framing is kept. The scrim is lifted around the space, and a
yellow marker names it. Under 800 px of height the title piece loses its drawing when
the cards below already show it, and an amount already on the button is not repeated.

- Building levels, ways off the island and rent cards are physical cards to pick, at
  least 150 px wide at 1440x900 for the levels. The chosen one is lifted and yellow
  with a mint check. A level out of reach stays visible, grey with a padlock, and its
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

**Choosing on the board.** Travel, championship, card targets and forced sales leave
the board lit and use a low strip of the same tray: what the picked space means, a
list for the keyboard that says how many spaces can be picked, then the confirmation. Properties for sale carry shop tags
whose hole takes the check mark, and a gauge shows how much of the debt the sale
covers.

**City card.** A portrait leans at the left of a white sheet: a frame in the
country's colour, the drawing coming out of it, the name on a ribbon and the one
figure that matters, green when it is yours and red when you pay it. The sheet lists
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
sentence about that player. It takes no focus, covers no space and lasts as long as the
band would. A card that lands on you, such as a birthday you pay for or an earthquake
that can only strike your city, is your event: it takes the stage, in the colour it has
for you, and says what it does to you (`card-news.ts`). On a shared screen, both apply
to every player of that screen. A spectator only ever sees notes.

- **Who starts** is a toy wheel with one face per seat, names on ribbons in the
  corners where the players sit. The answer is stamped in the place of the question,
  over the order of play in medallions. It opens once the board is drawn, and gives
  the time that took back from its spin.
- **A card** is the same drawn card everywhere (`DrawnCard.tsx`): on the stage, in the
  help and in a hand. Its 25 drawings are in `CardArt.tsx`; see
  [docs/CARD_ART.md](docs/CARD_ART.md).
- **A tax** is stamped as its amount, the figure being the news, with the reason on the
  label.
- **A purchase out of reach** shows the city in its owner's colour, the price on a
  tag, the buyer sad and the owner laughing.
- **A bankruptcy** hangs on a red board that drops from behind the clock, between the
  two top players (`RuinBanner.tsx`), and names the debt and who is owed, while play
  goes on under it. The last one ends the match, so the podium tells it instead.
- The reading time runs out along the lip of the Continue button. Cards hold for
  8 seconds, taxes for 6 and a purchase out of reach for 4; Continue and Escape end a
  hold. The Director shows a moment before the choice that follows it.
- **Money** hangs on the medallion it leaves or reaches: a large leaning tag, red for a
  payment and green for a gain, while the bills fly. The capsule counts at the same
  time and stops before the next decision or moment opens.
- Figurines act: `PawnPortrait` takes a `mood` (calm, joy, sad, shock, asleep, dizzy).

## End of the match

The podium replaces the board with a yellow sunburst. The winner's name is the
largest title of the game, with the reason in one line. Each player stands on a step
in their colour, with their fortune on it; the winner is larger and holds the cup.
Steps and list follow the server's order, which has no ties: equal fortunes are
separated by the rules, and bankrupt players stand in the order they went out, dizzy.
The winner leads even when another player is richer. The match clock is gone, and the
top piece keeps only the tools that still answer something: sound, room, help, menu.

The white sheet on the right gives the detail (cash, properties, total) and the two
actions. The game log and "Show the board" are small links under them; the board
returns with one button to come back to the podium.

## Menus and tools

- **Pause** is a violet plate with the players peeking over it. They sleep while the
  match is paused. Leaving turns the plate red, your own figurine sad, and makes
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
  name or the room code. A lost connection hangs as a tag under the match clock. A reason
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

## Drawings

`iso.tsx` holds the isometric kit (boxes, roofs, trees, lots). `CityIllustration` and
`SpaceArt` are built from it, take the owner's colour in `--roof` and the country's in
`--accent`, and keep the interface outline at every size. `CardArt`, `Trophy` and
`PawnPortrait` are flat drawings with the same nuit outline, round joins and one tone
of shade. All of them are inline SVG: no raster art ships in the interface.

## The board

- **Track.** A two-tone edge and slightly raised lots. Each lot is printed in two
  parts: the city ground with its buildings and a small name, then a strip with a large
  price, which becomes the rent in the owner's colour once sold. A beach is one piece
  of sand. No other label repeats ownership or development.
- **Buildings** never hide the name or the amount below them. Gabled houses, a hotel
  with two wings and a golden finial, and a flag on bare land distinguish the levels
  without tall towers.
- **Pawns** walk on a road just inside the lots and stand on the free inner quarter of
  the corners.
- **Corners** are recognizable silhouettes: a palm island, a festival arena, an airport.
  Start is printed flat, so nothing tall stands at the front.
- **Centre.** A small town builds up with the match around a paved plaza where the dice
  land. An object is no taller than its distance to the lawn edge behind it, so pawns,
  lots, the road and the dice always stay in view; layout tests prove it.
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

French is the default and English is complete. Buttons name the real action. A dialog
never repeats its title or its figures in a sentence. A complete country is a
**monopole** in French and a complete country in English. Explain the server's fresh
random draws honestly, and never suggest a public proof for them; saved drand rooms
keep their own explanation and export.

An event says "you" only to the one player it happens to. For everybody else, and on a
shared screen, the sentence names the player.

## Do's and Don'ts

- Do keep the whole board dominant at every desktop size.
- Do keep the corner players and the required action visible together.
- Do keep one yellow action per screen.
- Do support two, three and four players; nothing assumes four.
- Do preserve mouse and keyboard access, distinct player colours and reduced motion.
- Do use original drawings and the confirmed France-to-world geography.
- Don't write in uppercase with letter spacing, and don't put a pill on everything.
- Don't use blurred shadows, glows, glass, gradient text or a coloured left stripe.
- Don't nest a card in a card, or repeat identical icon, title and text tiles.
- Don't rebuild the match as a dashboard, permanent sidebar or scrolling panel stack.
- Don't claim new desktop tests or frame rates passed before measured evidence exists.
- Don't mutate rules, money, ownership, turn order or dice in rendering code.
