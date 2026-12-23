# Pictures of the interface

Every picture in the interface is inline SVG drawn from one kit of parts,
`src/client/ui/iso-kit.tsx`. Nothing is downloaded, nothing is generated, and the
pictures follow the state of the match: the owner's colour on a roof, the pawn of
the player who drew the card, the roll of a card that moves a pawn.

No competitor artwork is shipped or used as a source. All geometry is original.

## The kit

- **Projection:** 2:1 isometric, one unit of ground is 24 by 12 pixels.
  `at(x, y, z)` turns ground coordinates into a point of the picture. The left and
  right faces of a box are always the same two shades, so light comes from the upper
  left everywhere.
- **Parts:** `Box`, `Slab`, `Poly`, `House`, `Tree`, `Palm`, `Parasol`, `Flag`,
  `Coins`, `Bills`, `Die`, `Car`, `Cup`, `Drum`, `Road`, `Town` (the pale blocks behind a
  wide scene) and `Dust` (unseen until a building lands on its lot). `OnGround` and `OnWall` lay a flat drawing on a surface.
- **Frames:** a scene names the rectangle that must always be seen whole (`Frame`), and
  the picture fits it in any box, wide or tall. What fills the rest and may run off an
  edge (sea, road, pale town) is marked `data-scenery`. A test looks at every space and
  every card and fails when anything else is cut.
- **Colours:** walls are white with cool grey shades. `--region` tints the ground,
  `--owner` paints roofs and flags. Use a player's colour only for something that
  player owns, or for the pawn itself.
- **Pawns:** `PawnFigure` in `PawnPortrait.tsx` shares its hats and faces with the
  portraits. It can rest, cheer or shrug, glad or sorry.

## Where they are used

| Component | Scene |
| --- | --- |
| `PlaceScene` | A space on its sheet: a city at each building level, a beach, the corners, tax |
| `CardArt` | One scene per Chance card; `wide` runs edge to edge in the moment, the default is the stamp of How to play |
| `Notice` | The city somebody cannot afford under its owner's colour, the price on a sign and the buyer |
| `MatchResults` | The podium, one step per rank, for any number of players |
| `NotFound` | A road that ends at the edge of the board |

A good card stands on green ground and a bad one on warm ground, so the picture says
which it is before the words do. Every card also has a title and one short line.

## Adding a scene

1. Start from the nearest existing scene and move its parts. Add a part to the kit
   only when a second scene can use it.
2. Draw from back to front: SVG has no depth, so order decides what covers what.
3. Check it at three sizes: 620 pixels wide in a moment, about 125 in the catalogue and
   on a phone. Something that reads only at full size does not belong in the stamp.
4. Keep room at the lower left of a wide scene for the portrait that stands on its edge.
5. Mark the picture `aria-hidden`; the words beside it carry the information.

The social card (`public/social-card.svg` and its 1200 by 630 PNG) is drawn from the
same parts. A card reading moment lasts as long as ANIMATION.md says; the picture never
delays the queue.
