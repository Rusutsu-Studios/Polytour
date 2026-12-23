# Original card art

Every Chance card has its own drawing in `src/client/ui/CardArt.tsx`: one subject
(a flag, an island, a cracked house, a die and an arrow) on one bright colour with
two-tone rays, readable as a 44-pixel thumbnail. The drawings are inline SVG, so
they need no download and follow the card's die roll.

House rules for a new drawing:

- A 120 by 120 square. One subject, large, that leaves the edge clear: the held-card
  preview crops a little of the top and the bottom.
- The outline is nuit, 3.4 units wide, with round joins, like every other toy of the
  interface. One darker tone gives the shade; no gradient, blur or texture.
- Colours come from the palette at the top of the file. The ground colour says
  nothing about good or bad: the band behind the card does.
- No text in the drawing, except a die face, a percent sign or a "P" for parking.
- Check it at 44 px, 116 px and full size beside its neighbours.

`DrawnCard.tsx` frames the drawing in white with a yellow deck behind it and a
question mark seal. The same card appears on the stage of a moment, in How to play
and, cropped, over a card held in a hand. In a match, a drawn card shows only its
title, its drawing and one short line; How to play keeps the full description and
rule notes. Good cards stand on a pink band, bad ones on a red band.

The notice for a purchase out of reach, the tax and the podium are compositions of
the same kit (`CityIllustration`, `SpaceArt`, `PawnPortrait`, `Trophy`), so they
follow the colours of the players and of the country without a file per case.

No competitor artwork is shipped. Property previews and physical banknote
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
