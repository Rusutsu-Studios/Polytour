# Original card art

Every picture of the game shares one style, a friendly clip-art on paper: flat shapes
in clear colours, a light paper grain, slightly fuzzy hand-cut edges, and no outline.

Every Chance card has its own subject in `src/client/ui/cards/<card>.webp`
(480x480, transparent), and so do Taxes: one subject, readable as a 44-pixel
thumbnail. `CardArt.tsx` draws the
background under it, so a card shows its colour before the picture arrives: gold
gives, coral costs, lilac hits a city, mint protects and aqua travels; the three kept
cards wear the colour they have in a hand and on the table. Detour and
Tailwind leave their lower right corner free for the die that was rolled. The match
fetches all of them a few seconds after it opens.

The maintainer generated the pictures from the prompts in `tools/art/card-recipe.json`,
one new chat for each, with a style reference attached that is not ours and stays out of
the repository. A prompt names the colour of the card, so that the subject stands out on
it. `node tools/art/card-cut.mjs src/client/ui/cards name=source.png` gives a picture with
a transparent background the same size and margins as the others.

House rules for a new picture:

- A square, one subject, large, that leaves the edge clear: the held-card preview
  crops a little of the top and the bottom.
- Drawn like the others: simple rounded shapes, at most one darker tone of the same
  colour for the shade, no gradient, no shine and no cast shadow.
- No outline, and no dark line around anything: colours part the shapes. On a card of
  nearly the same colour, a part takes another colour (the pig of Patron is pink, the
  helmet of Contractor orange) or a rim of a darker tone, like the coins and the shield.
  The night-violet line is for the frames, buttons and cards of the interface.
- No text, except what the game writes over it. The die of Detour and Tailwind is drawn
  by `CardArt.tsx` in the cream and brown of the drawn dice.
- No see-through hole inside a subject: a gold part cut out with a gold background is
  filled again, so the picture stands on any colour. Only real gaps, like the handles of
  the cup, stay open.
- Check it at 44 px, 116 px and full size beside its neighbours. Count the pips of the
  dice, and look for loose dots around small objects.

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
40, 45, 400, 390 (Guardian Angel), 77, 30, 306, 418 (Coupon) and 150, 42, 300, 409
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
transparent): a cut-out block seen with the board's camera angle, drawn like the cards.
It shows what stands on the board: the stadium, the island and the airport, and the
banknotes and coins of the cash piles for Start and Taxes. The prompts are in
`tools/art/notice-recipe.json`; the second image attached is the picture to replace,
which keeps the angle, the block and the margins. Draw them again when those models
change. The percent sign of the tax stamp is added by hand, since the prompts ask for no
text at all.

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

Four scenes show the heroine of the game, in `src/client/ui/notice/`:

| Picture | Size | Shown |
| --- | --- | --- |
| `buy.webp` | 1024x1024 | on the note of a purchase or a buyout out of reach (#98) |
| `buy-beach.webp` | 1024x1024 | on the same note, for a free beach |
| `bankrupt.webp` | 1536x936 | on the band, when a player is out |
| `doubles.webp` | 1536x904 | on the band, after three doubles in a row |

The images hold no text: every word beside them is HTML, in the language of the player.
No competitor artwork, name or composition is used in prompts or images.

The maintainer generated them from the prompts in `tools/art/notice-recipe.json`.

- One character: the heroine of `buy.webp`, with her brown bob, gold earrings, royal blue
  blazer, white top and dark grey trousers. Never redraw her from words: attach
  `buy.webp` as the second image, so that she stays the same. On the beach only the
  scenery is new, and she stands at exactly the same place.
- Her blazer is the only royal blue object of a scene. Sky, sea and windows stay
  turquoise.
- Poses: front facing, "exactly two arms, one from each shoulder". Calm expressions,
  disappointed or sheepish, never screaming.
- Review every picture at full size before showing it: trace each arm from its shoulder,
  count the hands, and check the pips of the dice. Thumbnails hide extra arms and
  floating objects.

Seat 1 is blue, so it wears the scene as it is. For every other player the game lays a
grey layer that holds just the clothes over the scene, and an SVG `feColorMatrix` colours
it (`NoticePicture.tsx` and `tintMatrix` in `tint.ts`): `tint-buy.webp` for the village and
the beach, `tint-bankrupt.webp` and `tint-doubles.webp`.
`node tools/art/clothes-layer.mjs out.webp source.png` makes such a layer from the royal
blue of a scene. Along the edges, where the cloth mixes with what lies beside it, the layer
covers every pixel with more than a trace of blue: a softer edge would leave a dark blue
line around a yellow or a pink blazer.

The end of a match shows `victory.webp` (1024x1387) beside the standings: the cup alone,
since the winner's own pawn stands on the podium. Its ribbon takes the winner's colour
through `tint-victory.webp` (`VictoryArt.tsx`), made in the same way.

The zero of the 404 page is `not-found/roundabout.webp`, the middle 916 pixels of a
1024x1024 picture, centred on its ring road: the round frame ends just inside the road, so
that the 0 stays even all around.

`tools/art/generate.py`, `find-sign.py` and `violet-scenes` made the first notice scenes,
in an older style with outlines. The game no longer uses any of these pictures.
