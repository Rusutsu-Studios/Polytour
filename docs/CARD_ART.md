# Original card art

Every Chance card has its own painted subject in `src/client/ui/cards/<card>.webp`
(480x480, transparent), and so do Taxes. They share the cartoon style of the notices:
one subject, bold outlines, readable as a 44-pixel thumbnail. `CardArt.tsx` draws the
background under it, so a card shows its colour before the picture arrives: gold
gives, coral costs, lilac hits a city, mint protects and aqua travels; the three kept
cards wear the colour they have in a hand and on the table. Detour and
Tailwind leave their lower right corner free for the die that was rolled. The match
fetches all of them a few seconds after it opens.

The maintainer generated the pictures from the prompts in `tools/art/card-recipe.json`,
with `buy-1.webp` as the style reference.
`node tools/art/card-cut.mjs src/client/ui/cards name=source.png` cuts a subject out of
its plain background and gives it the same size and margins as the others. They
replaced flat inline drawings, which had replaced three shared illustrations (#61).

House rules for a new picture:

- A square, one subject, large, that leaves the edge clear: the held-card preview
  crops a little of the top and the bottom.
- Painted like the others: rounded shapes, soft shade, a warm brown contour that
  belongs to the painting. Never a flat drawing with a night-violet outline: that line
  is for the frames, buttons and cards of the interface.
- No text, except what the game writes over it. The die of Detour and Tailwind is drawn
  by `CardArt.tsx` in the cream and brown of the painted dice.
- No see-through hole inside a subject: a gold part cut out with a gold background is
  filled again, so the picture stands on any colour. Only real gaps, like the handles of
  the cup, stay open.
- Check it at 44 px, 116 px and full size beside its neighbours.

`DrawnCard.tsx` frames the picture in white with a yellow deck behind it and a
question mark seal, on its lower right corner like on the board and on the fan of a
Surprise space. The same card appears on the stage of a moment, again when its player has
chosen a target, in How to play
and, cropped, over a card held in a hand. In a match, a drawn card shows only its
title, its picture and one short line; How to play keeps the full description and
rule notes. Good cards stand on a pink band, bad ones on a red band.

The same pictures stand wherever the interface talks about the same thing: the four
rules of How to play (Roll Again, Contractor, Taxes, Stadium Call), the three ways off
the island (`SpaceArt.tsx`), a forced sale before a city is chosen (Forced Sale) and the
news of the championship (Stadium Call).

`sale.webp`, a house turned into coins, is a card that nobody draws, like Taxes: it
stands in the news of what a player sells for a debt (`ChoiceNotice.tsx`), on lilac and
without a question mark. The strip of a sale is too low for its arrow, which is white too.

The small cards beside a player's name use `src/client/ui/held/<card>.webp` (66x90):
the heart of the three kept cards, cut from the large pictures at x, y, width, height =
40, 30, 400, 430 (Guardian Angel), 75, 40, 330, 420 (Coupon) and 150, 20, 310, 430
(Escape), then reduced once with a good filter. A browser that shrinks a 480-pixel
picture to 26 pixels makes it grainy.

The kept cards lying beside a player's money are printed from the large pictures
(`heldCardTexture` in `board-textures.ts`), upright for the default camera.

A Surprise space shows the same three cards everywhere (`SURPRISE_CARDS` in
`CardArt.tsx`): Windfall and Parking Fine behind Jet Set, with the question mark seal.
`SpaceArt.tsx` fans square cards; the board prints taller ones, because a lot is tall and
a card is about 40 pixels wide there (`surpriseHand` in `board-textures.ts`), without any
outline. The coloured cards are printed at once and their subjects when they arrive
(`surprise-pictures.ts`, which asks again a few times after a failure). After a change to that print, take the pictures of the board
centres (`docs/ANIMATION.md`) and the link preview (`docs/SEO.md`) again.

## Pictures of the board

A property is never painted or drawn by hand: `CityIllustration` shows it as a block cut
out of the board, made from the 3D scene by `src/client/scene/LotImage.tsx`. The top is
the lot's own print (its country's pavement, or the beach), the sides are the country's
colour, and on it stand the houses, the city's Hotel or the bungalow in the owner's
colour, with their shadows. Land in someone's hands carries the owner's flag; free land
carries a yellow sign and a free beach a parasol. A change to a model or to a pavement
reaches these pictures by itself. They load lazily with three.js; a plain block in the
country's colour holds their place.

The cards of the special spaces use `src/client/ui/space/<kind>.webp` (720x600,
transparent): the board's own Three.js models of the stadium, the island and the
airport, rendered alone on a cut-out block with the board's camera angle. Start and
Taxes are the same block with the banknotes and coins of the cash piles. Render them
again when those models or their shades change.

No competitor artwork is shipped. Property pictures and physical banknote
stacks are original code-native geometry.

## References used

- [Business Tour UI archive](https://interfaceingame.com/games/business-tour/):
  reference for centered purchase decisions, dimmed board, illustrated stages,
  visible price and remaining cash, and money surrounding the board.
- [Hasbro Monopoly instructions](https://www.hasbro.com/common/instruct/Monopoly_Vintage.pdf):
  reference for showing a drawn card and its instructions, and separating
  property price, rent and bank payments. These are interaction references;
  Polytour keeps its own engine rules and existing economy.

The card presenter shares the event Director with the scene. A card stays
visible for up to eight seconds (at least six when catching up) or until
Continue/Escape. Effects then resume in event order. Automatic recovery, reconnect
and snapshot replacement cancel the reading moment and reconcile to the server. The
server's existing decision clock continues; the moment does not pause a match or
change a rule.

## Generated notice scenes

The "cannot afford" note (#98) shows a generated cartoon scene, cropped
around its people, chosen by the player's colour (`src/client/ui/notice/buy-<seat>.webp`,
`buyout-<buyer>-<owner>.webp`). The images hold no text: their sign
stays blank, and every word beside them is HTML, in the language of the player.
No competitor artwork, name or composition is used in prompts or images.

**Recipe**, so later scenes and cards keep exactly this style. The full
prompts, seeds and edit chain are in `tools/art/notice-recipe.json`.

- Local ComfyUI with FLUX.2 [klein] 9B distilled, the Qwen3 8B fp8 text
  encoder and the FLUX.2 VAE: euler, 4 steps, CFG 1, 1344x768.
  `python tools/art/generate.py jobs.json outdir` queues jobs on
  `127.0.0.1:8188`; a job with `"source"` edits that image instead.
- Style sentence, appended to every new scene: vibrant cartoon board-game
  illustration, bold rounded shapes, saturated colours, soft cel shading,
  warm sunny light, big expressive heads, sunny sky, rounded houses, a blank
  cream wooden sign, no text.
- One character family: the buyer is the brown-bob woman of `buy-2`. Never
  redraw her: add new characters into her approved image instead (the
  buyout owner, an ordinary businessman holding the blank sign, was added
  this way), so she stays identical. Make the player colours by editing only
  the jacket colour, and keep her dark purple trousers. These edits keep the
  faces, poses and sign position, so one sign position serves every colour.
- Poses: symmetric and front facing, both hands busy, "exactly two arms, one
  from each shoulder". Calm expressions: frustrated or sheepish, never
  screaming.
- Review every candidate on a full-resolution crop before showing it: trace
  each arm from its shoulder, count the hands and fingers, and check that
  pockets, wallets and coins are what they claim to be. Thumbnails hide
  extra arms and floating objects.
- Run the tools with ComfyUI's bundled Python (it has Pillow, NumPy and
  SciPy). `find-sign.py image.png` measures the blank sign, for a
  scene that would write on it.

Seats 1 and 3 (blue and green) have painted scenes. For the others the game lays the
player's colour over one of the painted ones: the coral scenes were made for an older red
and stand only under a layer. The violet scenes of seat 2, whose colour is now yellow, are
only the source of the recipe: they are kept out of the game, in `tools/art/violet-scenes`.
The layers `tint-buy.webp`, `tint-buyer.webp` and
`tint-owner.webp` hold just the clothes, in grey, and an SVG `feColorMatrix`
colours them (`castScene` and `tintMatrix` in `NoticePicture.tsx` and `tint.ts`).
`node tools/art/clothes-layer.mjs out.webp source.webp other.webp...` makes such a
layer from the pixels that differ between two colours of one scene; `--blue` finds
the clothes in a single image instead, so a new scene needs only one picture with
the blazer as its only royal blue object.

The bankruptcy and triple-double notices have one picture each, `bankrupt.webp` and
`doubles.webp`, painted with the royal blue blazer of seat 1. `tint-bankrupt.webp` and
`tint-doubles.webp`, made with `--blue`, colour it for every other player (`SoloPicture` in
`NoticePicture.tsx`). The maintainer generated both from the prompts in the recipe file, with
`buy-1.webp` as the reference. `VIEWS` names the part of the 800 x 470 stage that a frame
shows, the whole scene in a moment and the player alone in a note. `bankrupt.webp` and its
layer (1144x698) are cut to the painting, with 28 rows of plain sky added above the rain
cloud, which touched the top; its stage is 800 x 488 for them. `doubles.webp` has its
sky and edges stretched to fill the stage: they are only a reserve, and its view leaves
them out.

A beach out of reach shows `buy-beach.webp`: `buy-1.webp` with its scenery alone repainted
by the maintainer. The woman and the sign kept their exact place, so `tint-buy.webp` and
`SIGNS` serve it too.

The end of a match shows `victory.webp` (1024x1387) beside the standings: the cup alone,
since the winner's own pawn stands on the podium. Its ribbon takes the winner's colour
through `tint-victory.webp` (`VictoryArt.tsx`), made with `--blue --ribbon`: satin has
reflections too pale to pass for blue, so the layer takes all that the ribbon encloses.

The zero of the 404 page is `not-found/roundabout.webp`, the middle 948 pixels of a
1024x1024 picture. The round frame would cut the houses and trees of its corners, so lawn
is painted over them. The maintainer generated these three from the prompts in the recipe file, with `buy-1.webp` as
the reference.
