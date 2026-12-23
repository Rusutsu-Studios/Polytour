---
name: Polytour
description: A calm map application whose map is the board. White panels at the edges, water around the board, and the player's own colour as the only accent.
colors:
  surface: "#ffffff"
  surface-2: "#f4f6f7"
  surface-3: "#e9edf0"
  line: "#e2e7ea"
  line-strong: "#7f8b93"
  ink: "#15191e"
  ink-2: "#56616b"
  water: "#d6e8ee"
  gain: "#1d6b4a"
  gain-tint: "#e7f2ec"
  danger: "#a3213f"
  danger-tint: "#fbeaee"
  warn: "#8a5a00"
  warn-tint: "#faf1dd"
  player-1: "#be3d24"
  player-2: "#236cce"
  player-3: "#8151b5"
  player-4: "#26764c"
typography:
  display:
    fontFamily: "Figtree Variable, Figtree Fallback, system-ui, sans-serif"
    fontSize: "30px"
    fontWeight: 700
    lineHeight: 1.2
  title:
    fontFamily: "Figtree Variable, Figtree Fallback, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 700
    lineHeight: 1.2
  body:
    fontFamily: "Figtree Variable, Figtree Fallback, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "Figtree Variable, Figtree Fallback, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 600
  caption:
    fontFamily: "Figtree Variable, Figtree Fallback, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
rounded:
  small: "7px"
  control: "10px"
  panel: "14px"
  full: "999px"
spacing:
  gutter: "16px"
  sheet: "20px"
  moment: "28px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.surface}"
    rounded: "{rounded.control}"
    padding: "10px 18px"
    height: "44px"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "10px 18px"
    height: "44px"
  button-danger:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.surface}"
    rounded: "{rounded.control}"
    padding: "10px 18px"
    height: "44px"
  sheet:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.panel}"
    width: "392px"
  moment:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.panel}"
    width: "620px"
---

## Overview

**Creative North Star: "Atlas".** Think of a good map application. The map is the
board; the interface is a few white sheets laid at its edges. Everything that is
not the board stays quiet, so the only strong colours on screen are the board's
own and the player's.

Three ideas carry the whole system:

1. **The board is the page.** During a match it owns the window. Players sit on
   one line at the top, tools in a small rail on the left, the roll button at the
   bottom. Everything else opens on demand and closes again.
2. **The accent is the player.** Buttons, focus rings and selections take the
   colour of the seat this browser plays. Before a seat exists they are ink and
   green. Polytour has no brand colour that competes with a player's.
3. **Every place has a picture.** Cities, beaches, corners, cards and results are
   drawn with the same isometric kit, so a sheet about Lisbon looks like the
   Lisbon on the board.

The board itself is a 3D scene with its own rules, kept in the section
"The board" below. The interface never restyles it.

## Colors

- **Surfaces.** White for every panel, `surface-2` for hover and quiet blocks,
  `surface-3` for the track of a segmented control and for disabled buttons.
  `line` is the hairline between rows; `line-strong` outlines fields and
  secondary buttons.
- **Ink.** `ink` for text, `ink-2` for what supports it. On the water, supporting
  text uses `#46525c`, because `ink-2` is too light there.
- **Water.** The ground behind the board and beside the home panel: `water` with
  the depth contours of `styles/water.svg`. Modal dialogs lay the same water over
  the page at 68% (`--scrim`): the board stays visible but steps back.
- **Accent.** `--accent` is `--seat` when this browser holds a seat, else ink.
  `--select` (checked options, sliders, switches) falls back to green. Hover and
  press darken a player colour; ink lightens instead. White text passes AA on all
  of them.
- **Whose moment it is.** The accent follows what is on screen, not the last message
  of the server. A moment about one player wears that player's colour through
  `.seat-scope`, and on a shared screen the accent stays neutral until the needle has
  named who starts.
- **Meaning.** `gain` is money won. `warn` is money owed, missing, or time running out.
  `danger` (a crimson, away from the red seat) is only for an error or an action that
  cannot be undone. Money that leaves a player is written in ink with its minus sign:
  a loss never looks like the red player. Each colour has a tint for a block of text.
- **Players.** The four colours come from `PLAYER_COLORS`. They appear on pawns,
  roofs, flags, rents, portraits, the bar of the player whose turn it is, and the
  wealth bars of the results.

**The Identity Rule.** A player is a colour plus a name plus a hat, never a colour
alone and never a symbol. Portraits (`PlayerAvatar`) and pawns in pictures
(`PawnFigure`) share one set of drawings with the 3D pawns.

## Typography

One family, Figtree, variable and self-hosted (`@fontsource-variable/figtree`,
OFL 1.1). The page asks for it before its styles (`index.html`), and until it is there
"Figtree Fallback", Segoe UI fitted to the same width and height, holds its place, so no
line moves. No capitals, no letter spacing: hierarchy comes from size, weight and ink.

| Use | Size and weight |
| --- | --- |
| The sentence of a moment, the winner | 30 / 700 |
| Home and 404 headings | 32-34 / 750 |
| Name of a place on its sheet | 26 / 700 |
| Title of a dialog | 22 / 700 |
| Sheet header | 18 / 700 |
| Lead text, moment details | 17-18 / 400 |
| Body, buttons, rows | 15-16 / 400-600 |
| Labels, notes | 14 / 400-600 |
| Captions, network readout | 13, the floor |
| Balances on the player line | 22-24 / 700 |

Money, countdowns and dice use tabular figures. An amount never leaves its unit
(`typeset()` inserts the non-breaking spaces). Long names end with an ellipsis on
the player line and in the turn order, and carry the full name in `title`.
Anywhere a sentence is about a player, the name wraps instead.

## Layout

Desktop first: 1280x720 is the minimum, 1440x900 and 1920x1080 the main targets.
Every DOM layer has one size, `--ui-zoom` in `index.css`: 1 on a laptop, 1.15 at
1920x1080, then the same proportion of the window in steps up to 2.3 at 3840x2160. The
home page, the lobby and the match share it, so nothing shrinks from one to the next. The
canvas never zooms. Inside a zoomed layer, divide viewport units by `--ui-zoom`.

**Home and lobby** share one shell: a white panel on the left (480 px on the home page,
780 px in the lobby, 448 and 720 px on a small screen) and the live board on the water
beside it. It is one and the same board (`ui/ShellBoard.tsx`): entering a room, it slides
to its new place while the panel opens, and it is never out of sight or cut by the window. The name of the game
sits on the panel, personal tools over the water, credits at the foot. The 404 page and
the first paint in `index.html` use the same two parts.

**Match.**

- *Player line*: one white bar centred at the top. Each cell holds a portrait, a name, a
  balance and the Chance cards the player keeps, each a small card with the sign of what
  it does (wings, percent, boat). Cells have one fixed width: a highlight travels to the
  player who decides, whose cell says so in words and drains its time along the base, and
  no name or amount ever slides. A gain or a payment shows for a moment beside the
  balance. The line loops over the players and is not limited to four.
- *Clock* top left, *tool rail* on the left edge (view, sound, journal, dice,
  rules, help, room, pause).
- *Action*: the roll button alone at the bottom, 56 px high. When someone else plays, one
  line of text takes its place. It stands under the middle of the board: when the board
  makes room for a sheet, the action follows it (`--board-shift`).
- *Place sheet* (392 px): any decision about a space opens beside the board, on the side
  opposite that space, and the board makes room so nothing on it is covered.
  `ui/sheet-dock.ts` picks the side and the free part of the window; the camera frames the
  board inside it (`scene/board-framing.ts`), so the picture always fills the window. When
  the player has zoomed in, the frame moves just enough to keep the space in sight. Both
  are tested. The board beside it answers the first press (`ui/press-beside.ts`): another
  space opens its own sheet and the decision waits in a tab under the board, with its
  place, its price and the time left. A press on the water leaves the decision where it
  is.
- *Corner sheet* (348 px): answers given on the board itself (World Tour, host,
  card targets, forced sales) keep to a bottom corner, with a list for the keyboard.
  In a forced sale each price is a tag on its property; neighbours take turns nearer and
  farther from the road, so no tag covers another (`scene/sale-labels.ts`).
- *Tools* (journal, dice, room) open as a sheet after the rail, on the left. The
  journal takes the full height and groups what happened turn by turn, newest first.
- *One sheet at a time*: a space being read closes when a decision opens.
- *The board holds its place* between two linked decisions and while dice, pawns or
  money move (`ui/use-held-dock.ts`). It returns when the turn has passed, when the
  player closes what they opened, or after a calm moment.

**Moments.** What happens to the player of this screen (own card, own tax, own refusal,
a card that touches them) takes the stage: a centred card of 620 px, told to them. The
same event for somebody else is a *note* of 392 px at the bottom right, written about
that player, with the same drawing; the board stays in view and usable.
`ui/card-story.ts` decides which, and writes the sentence.

**Dialogs.** Settings is one window of 920 px
that never changes size, so its tabs do not move under the pointer. How to play and
What's new are side sheets (`.side-sheet`, 520 px): right on the home page, left in a
match, where the tools open.

Below 900 px wide sheets rise from the bottom and the panel stacks above the board.
That layout is best effort and must stay usable at 390 px. In a very short window
every dialog scrolls inside itself.

## Elevation & Depth

Flat, with one soft shadow. `--shadow` lifts what lies on the board (line, rail,
panels); `--shadow-lift` lifts what opens over it (sheets, dialogs, the roll
button). Hairlines separate rows inside a panel; a panel never contains another
panel. No blur, no glow, no gradient used as decoration.

## Shapes

Panels 14 px, controls 10 px, small chips 7 px. Fully round is reserved for the
player line, the roll button, portraits, switches and the two controls that float on
a picture. Icons are one set of 24 px line drawings in `ui/Icon.tsx`.

**Pictures** come from `ui/iso-kit.tsx`: a 2:1 isometric projection with light from the
upper left, white walls, a shaded side and a flat shadow at 9% ink. Buildings, trees,
palms, coins, notes, dice, a car and the cup are parts to compose, not images. Each scene
stands on one pale ground: green for a good card, warm for a bad one, the country's colour
for a city. A picture names the frame that must always be seen whole, whatever the shape
of its box; only scenery may run off its edges, and a test checks it. `PlaceScene` draws
the spaces, `CardArt` the Chance cards, `Notice`, `MatchResults` and `NotFound` their own
scenes. See [docs/CARD_ART.md](docs/CARD_ART.md).

## Components

Shared primitives live in `src/client/styles`; everything else has its stylesheet
beside its component.

- **Buttons** (`.button`): `primary` (one per screen, in the accent), `secondary`
  (outlined), `quiet`, `danger` (only to confirm something that cannot be undone),
  `small`. A busy button keeps its colour and shows a spinner. A blocked action uses
  `ActionButton`: `aria-disabled`, still focusable, with its reason in a short hint.
  With `waiting` (the server has not answered the last command) it stops answering at
  once and keeps its look for 200 ms, so no click is lost and nothing flickers.
- **`.icon-button`** closes and minimises; **`.text-button`** is a quiet action in words.
- **Fields**: `.field`, `.input`, `.select` (a native list with our arrows),
  `.segmented` for two to five answers, `.switch`, `.range` (its filled share is
  `--setting-progress`), and `summary` for a detail to open.
- **`.sheet`** with `.sheet-header`, `.sheet-body`, `.sheet-footer`: title on the left,
  close on the right, one scrolling body.
- **`.menu-row`**: a full-width row of the pause menu, icon, words and an arrow.
- **Place sheet**: a picture edge to edge, the name, one answer per line with its price
  and rent, what the choice changes, then one confirmation. What the rows and the button
  already say is not written again. The answers are radio buttons drawn as the lines of a
  table (`ui/ChoiceRows.tsx`): one Tab reaches them, the arrow keys choose. A level the
  player cannot take stays in the list, with a lock and its reason. Escape minimises
  without spending.
- **Moment** (`MomentCard`): a large picture, the player's portrait standing on its edge,
  one sentence, one line of detail, Continue. The time left to read runs along the foot
  of the picture. Chance cards, tax and "cannot afford" notices share it. Nothing else is
  added: a moment says one thing.
- **Turn order**: a compass between the players; its needle stops on the one who starts,
  then the question shrinks and the answer takes its place.
- **Results**: a podium with the players' pawns, the winner's name and reason, then a table
  of cash, properties and total with a thin bar comparing fortunes. Equal fortunes share a
  rank. The winner always leads, even when three complete countries leave someone richer.
- **Pause menu**: Continue first, then rows. A vote lists every human player with a
  portrait and an answer. Leaving asks once more, and staying is the first button.
- **Settings**: categories and language on the left, one setting per row on the right,
  its name left and its control right.

## Motion

Interface changes take 140, 220 or 320 ms with one curve
(`cubic-bezier(0.2, 0.75, 0.2, 1)`). A moment enters once, rising 28 px. Each event has
one signature movement: the needle turns, the confetti falls once, the reading line
runs out. Nothing loops except the spinner and the idling car of the 404 page.

**The purchase.** Saying yes is the one act that is celebrated inside the sheet: the
houses hop and land on their lot with a little dust and the flag of the player is planted,
in less than half a second (`payoff-*` in `PlaceSheet.css`). It starts with the press,
while the server answers, and holds nothing back: the answer has left already, and a sheet
that closes meanwhile lets its picture finish before it fades.

**Sheets.** `ui/sheet-motion.ts` is the one place that moves them. A sheet slides in
whole from its own edge, opaque from its first frame, with the length and curve the
board uses to make room. It leaves in 160 ms: React closes it at once, so focus and
clicks already belong to what follows, and only an inert picture of it
(`[data-leaving]`) fades. A moment whose time runs out fades inside its reserved time.

Reduced motion follows the player's own setting through `data-reduced-motion` on `<html>`
and the presenter's `reducedMotion`. Stylesheets never read `prefers-reduced-motion`
themselves; a unit test enforces it. Reduced motion shows the final state at once and
hides the reading line: no transition, no exit, no hop, and the board jumps to its frame,
in the match as on the way to the lobby. Only the turn timer still runs. An e2e test reads
the computed durations of the whole page.

## The board

The 3D scene is described in [docs/ANIMATION.md](docs/ANIMATION.md). What the interface
relies on:

- A fixed isometric orthographic view from the Start corner; play leaves it to the left.
  `frameBoard` keeps all four corners between the player line and the action.
- Each lot has a ground in its country's colour, carrying the name, and a pale strip
  with the price in ink or, once sold, the rent in the owner's colour. Buildings show
  the level and never hide the name or amount.
- The dice land on a paved plaza in the middle of a small town and take the roller's
  colour.
- The board draws ownership, level, festivals and the championship. The interface does
  not repeat them over it.
- Without WebGL, `BoardFallback` draws the same ring of 32 spaces as plain buttons.

## Voice

French by default, English complete. Short sentences that name the real action: "Buy",
"Roll the dice", "Atlas cannot afford Faro". A complete country is a "monopole" in
French and a "complete country" in English, everywhere. No slogans, no exclamation outside a win or the
first turn, no explanation of what the screen already shows.

**The Honesty Rule.** Randomness is explained as it is: fresh server draws with equal
chances. Only saved drand rooms may speak of a public proof.

## Do's and Don'ts

- Do keep the whole board visible at every desktop size, and move it aside rather than
  cover the space a decision is about.
- Don't move the board while dice, pawns or money are moving.
- Do use the primary button once per screen, in the player's colour.
- Do draw a new scene from `iso-kit` before considering an image file.
- Do check long names, `12 345 000`, both languages, and two to four players.
- Do keep focus visible, Escape working and focus returning to where it came from.
  Whoever plays on the keys finds the roll button focused when their turn starts. An
  answer that held the focus before a card or a notice has it again after, and focus
  never falls back to the page (`ui/focus.ts`).
- Do check every surface in forced colours: an outline instead of the shadow, and a
  selected answer the system colours still show.
- Don't turn the match into a dashboard: no permanent sidebar, no stack of cards.
- Don't add a colour that is not a surface, a meaning or a player.
- Don't write small letter-spaced capitals, wrap words in pills, blur the board, or mark
  a card with a coloured side stripe.
- Don't put a panel inside a panel.
- Don't rely on colour alone to say who, or whether an answer is selected.
- Don't compute rules, money or turn order in a component; ask the shared engine.
- Don't claim a frame rate or a browser check that was not measured.
