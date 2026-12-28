# Game design (new-room rules v0.4; v0.2–v0.3 saved rooms retained)

Polytour is a fast, aggressive property game for two to eight players. A room has
eight seats (four in rooms opened before rules version 15) and opens with its creator
alone: its leader can seat server bots in empty places, and several people can share one
screen. A friend takes an empty place, or a bot's once the room is full. A player who
takes over a bot, or a player who is gone, mid-match inherits that seat's cash, cities,
cards and turn (`PlayerControlChanged`); nothing else changes, except that a decision
that seat was making starts its clock again. The board, the prices and the limits are the same at
every table size. Compared to classic
Monopoly: a smaller board (32 tiles), bigger rents, **buyouts** (you can take an
opponent's city), several **instant-win monopolies**, and a round limit so a match
has a configurable duration. The user's default is a two-hour maximum; instant
wins and bankruptcies can end a match earlier.

New rooms (rules version 17, `economyRule: "reference"`) follow the reference
game's economy: its rent grid laid side by side on Polytour's board, its fees and
its protections. Rooms saved under rules versions 2–3 keep the original
**prototype** economy; the differences are noted where they apply. All numbers live
in `src/shared/board/` as config and get checked with the simulator (`pnpm sim`) -
never hard-code them in logic. See [REFERENCE_PARITY.md](REFERENCE_PARITY.md) for
the sources and the values that remain interpolated.

## Design pillars and v1 boundaries

- **Fast, decisive, and legible.** A player should have one meaningful decision at a
  time. Timed matches finish within their limits; unlimited matches wait for a
  win condition without a stalemate rule.
- **Luck creates a problem; choices solve it.** Dice and cards create uncertainty,
  while buying, building, buyouts, and positioning decide the result.
- **No pay-to-win.** Match rules, starting resources, RNG, and available decisions
  are identical for every seat. Cosmetic items may never affect a match.
- **No negotiated trades in v1.** Direct player-to-player offers are intentionally
  out of scope: they slow a 20-minute match, are difficult to time out fairly, and
  make bots much weaker. Buyouts are the fast, public property-transfer mechanic.

The server owns turn order, deck order, and all random draws. Live dice come from
fresh server Web Crypto for each roll in new matches, without an external beacon
wait. Saved drand matches retain their committed-round dice mode. Live Chance draws
use fresh server `EngineContext.chanceEntropy` to select uniformly among remaining
cards, independently of the seeded setup. The seeded PRNG still handles setup and
repeatable simulations; only simulations use a seeded draw sequence. See
[RANDOMNESS.md](RANDOMNESS.md). The rules below are written to be deterministic:
when several legal targets are otherwise equivalent, the lowest tile index wins
the tie.

## Match setup, laps, and rounds

1. The server chooses a random occupied starting seat with the match PRNG, then
   keeps a fixed cycle around the board: bottom-right → bottom-left → top-left →
   top-right (table seats 3 → 0 → 4 → 6 → 1 → 2 → 5 → 7), skipping empty and
   bankrupt places. Up to four players sit in the corners and read 3 → 0 → 1 → 2.
   `turnOrder` rotates that cycle so the selected starter comes first. The opening
   wheel reveals the server's choice before the first decision clock and bot move.
   Every player starts on Start with configured cash (default 2,000,000), no property,
   no cards, and zero completed laps. Saved rooms and lobbies through version 10
   retain their original shuffled order; active matches never reorder on reconnect.
2. A **lap** is a clockwise crossing from tile 31 to tile 0. Crossing it immediately
   pays the Start salary and increments that player's lap count. Landing on Start by
   clockwise movement *is* that crossing: salary is paid once and one lap is counted,
   never twice. From rules version 13 that landing pays **150% of the salary**
   (600,000 by default) instead of the flat amount, rounded down as a payout; a move
   that crosses Start and stops anywhere else pays the flat salary, and saved rooms
   through version 12 always pay it flat. From rules version 15 the pawn that stops
   on Start also earns one extra roll (see Corners and special tiles). Every clockwise move (dice, World Tour,
   forward movement cards) pays salary exactly when its path crosses Start.
   Backward movement and "go to Island" never pay salary or count a lap.
3. A **round** ends when every non-bankrupt seat that was still in `turnOrder` at
   the start of that round has completed one turn. Extra rolls (a double, a stop on
   Start, Roll Again) remain part of that same turn. Bankrupt seats are skipped thereafter.
4. The match's wall-clock deadline is `startedAt + timeLimitMinutes * 60,000`.
   A persistent server alarm ends it at the configured 20/60/120-minute limit.
   Pending landing effects and owed payments settle deterministically without a
   new dice roll before highest net worth wins using the standings tie-breaks.
   A separate round limit
   applies to short tests/simulations; the timed preset uses a 10,000-round safety
   cap. The fourth duration choice, **∞**, explicitly stores `timeLimitMinutes: null`:
   it has no wall-clock deadline or round cap, and ends only through an enabled
   monopoly condition or the last player standing. Decision timers still apply.
   Missing duration in legacy round-only games retains their round cap.
   Twenty rounds are not labelled twenty minutes.
5. Three initial festivals are selected among cities only by default. New rooms
   spread them across different countries: with three configured festivals, a
   country receives more than one in about 3% of matches. For two through eight
   festivals, the chance of a repeated country is one percentage point per
   configured festival. All countries use the same rule; Portugal has no special
   weighting. A rare draw can still put all three in one country. Above eight
   festivals, repetition is unavoidable: every country receives one before the
   remaining festivals are assigned to other distinct cities. The configured
   count is always retained, with no duplicate tiles. Rooms through version 11
   keep their original unrestricted seeded shuffle. Saved reference rooms
   (versions 4–6) retain festivals on cities or resorts; prototype rooms also use
   cities only. Each doubles the rent of its tile for the whole match and combines
   with the other modifiers (see Economy). Festival count is configurable.

> Mechanics are not protected by copyright, but names and art are trademarks. Board
> theme, city names, card names, and visuals must be our own.

## Board (32 tiles)

Corners at 0, 8, 16, 24. Each side has 7 tiles between corners. Prices rise clockwise.
Each colour group is one country. Like the classic tour board, a group stays together
on its side; a two-city group may frame a resort or the tax office.

| # | Side 1 | # | Side 2 | # | Side 3 | # | Side 4 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | **Start** | 8 | **Island** | 16 | **Championship** | 24 | **World Tour** |
| 1 | A1 | 9 | C1 | 17 | E1 | 25 | Resort 4 |
| 2 | A2 | 10 | C2 | 18 | Resort 3 | 26 | G1 |
| 3 | A3 | 11 | C3 | 19 | E2 | 27 | G2 |
| 4 | Resort 1 | 12 | Chance | 20 | Chance | 28 | Chance |
| 5 | B1 | 13 | D1 | 21 | F1 | 29 | H1 |
| 6 | B2 | 14 | Resort 2 | 22 | F2 | 30 | Tax |
| 7 | B3 | 15 | D2 | 23 | F3 | 31 | H2 |

8 countries (A–H), 20 cities, 4 resorts, 3 Chance, 1 Tax. The current names run
France (A: Lyon, Marseille, Paris), Italy (B: Naples, Milan, Rome), Portugal
(C: Faro, Porto, Lisbon), Germany (D: Hamburg, Berlin), Switzerland (E: Geneva,
Zurich), United States (F: Chicago, Los Angeles, New York), South Korea (G: Busan,
Seoul) and Japan (H: Osaka, Tokyo). Cities within each country follow increasing
municipal population, with the largest last. The resorts at tiles 4, 14, 18 and 25
are Seychelles, Maldives, Bora Bora and Hawaii. Destination names are presentation
only: tile positions, colour groups, purchase prices, construction costs and rents
stay unchanged. Saved legacy boards retain their original destination names.

## Economy (starting values)

| Parameter | Value |
| --- | --- |
| Starting cash | 2,000,000 (configurable) |
| Salary for crossing Start | 400,000 (configurable) |
| Salary for landing exactly on Start | 150% of the salary; 600,000 by default |
| Players | 2-8; empty seats stay empty or take a bot |
| Time limit | Whole minutes, from 15 to 1,440 (one day), or ∞; exact entry also accepts durations above 120 (e.g. 200); shortcuts 20/60/120; default 120 (then highest net worth wins) |
| Round limit | 10,000 safety cap for timed games; none for ∞; custom tests/simulations use shorter caps |
| Initial festivals | 3 (configurable); cities only with ×2 rent (saved reference rooms: cities or resorts) |
| Sell-back to bank | 100% of invested value (prototype: 50%) |
| Buyout price | 2× invested value (paid to owner) |

**Tile-specific economy:** each side of the board is one price tier. A house costs
50,000 / 100,000 / 150,000 / 200,000 on sides 1–4, and land rises from 60,000 on the
first French cities to 400,000 at Tokyo. Each city's land, house, hotel and rent
values are in `src/shared/board/city-economy.ts` (`REFERENCE_CITY_ECONOMY`). The
rents and three-house totals are the reference values; a few totals and the hotel
costs are interpolated (see REFERENCE_PARITY.md). Prototype rooms use
`CITY_ECONOMY`, a linear grid with the same first-city and Tokyo costs.

**Build levels** (each cost is incremental). In the reference grid, bare land earns
little; House I earns `r`, House II about `2r`, House III about `3r`, and the
Hotel `5.5r` to `6r`:

| Level | Name | Build cost | Rent, first city → Tokyo | Notes |
| --- | --- | --- | --- | --- |
| 0 | Land | Tile land price | 2,000 → 50,000 | |
| 1 | House I | Tile house price | 25,000 → 200,000 | |
| 2 | House II | Tile house price | 50,000 → 400,000 | |
| 3 | House III | Tile house price | 75,000 → 600,000 | |
| 4 | Hotel | Tile hotel price | 150,000 → 1,100,000 | Return to owned House III after a completed lap; direct-hotel setting is an exception. **Cannot be bought out or swapped** |

Prototype rooms instead charge 20/60/100/140/280% of the land price `L` and keep a
sixth level, the **Landmark** (1.5 × the hotel cost, rent 4 × L, only on your own
Hotel). There, the Landmark rather than the Hotel cannot be bought out.

`invested value` is a pure function of a tile and current level: the sum
of the build costs of every level from Land up to that level. It does not depend on
what was actually paid, so a free Contractor level counts, a level destroyed by
Earthquake no longer counts, and rent, tax, Championship effects, and buyout prices
never count. The first city's Hotel has invested value 360,000 and Tokyo's 1,500,000.
A resort's invested value is its price.

New rooms freeze `sellBackPercent: 100`: a forced sale returns the land and all
standing construction costs, so a city is not discounted again when covering a
debt. Rent and festival/championship multipliers never inflate its sale value.
This is Polytour tuning, not a verified reference-game liquidation percentage.
Existing v0.2/v0.3 games without the marker retain their 50% refund; preexisting
lobbies freeze `sellBackPercent: 50` when started.

**Integer money and rounding.** Money is always an integer. Coefficients are stored
   in config as integer percentages (e.g. House III rent `140` = 1.4 × L) and evaluated
with integer arithmetic, never floating-point multiplication. Whenever a rule takes
a fraction of an amount, charges to a player round **up** (tax, Audit, Coupon rent)
and payouts to a player round **down** (sell-back refunds).

On an unowned city, the active player may decline or buy it at any level from Land
through their current unlock cap, paying every intervening cost in one transaction.
On their own city, they may decline or raise it to a higher unlocked level in one
transaction. Before their first completed lap, a player can own at most two houses
on a city in reference rooms (three in prototype rooms); after it, a purchase can go
straight to House III. In new rooms, an initial purchase stops at House III even if
the player has completed a lap. An owned city
with fewer than three houses also stops at House III for that landing. Hotel is
available on a later landing when the city already has three houses and the player
has completed at least one lap. The explicit `hotelsDirectly` custom setting bypasses
these hotel prerequisites. The `hotelsAllowed` room option (on by default; missing
on older saves counts as on) removes Hotels altogether when it is off: every city
stops at three houses for purchases, later visits, the build after a buyout,
Contractor, Patron, bots and timeouts, and `hotelsDirectly` is ignored. Such a room
has no city protected from buyouts and swaps. In prototype rooms, the Landmark is only available when
that player lands on their own Hotel; reference rooms stop at the Hotel. An action
is legal only when its full cost leaves the buyer with cash of at least zero.

This progression is frozen as `hotelPurchaseRule: "staged-hotels"` for new rooms.
The engine still honours `"legacy-lap"` for existing version-2 rooms and simulations;
new rooms use the current `RULES_VERSION` in `src/worker/GameRoom.ts`.
The server cannot accept an internal rule marker through room settings. A stale
pending choice cannot bypass the new cap. See
[REFERENCE_PARITY.md](REFERENCE_PARITY.md#hotel-progression-and-source-checks--1-october-2026)
for the historical reference evidence and the retained Polytour lap condition.

Three modifiers raise rent: a monopoly, every city of one country (×2), a festival (×2)
and the Championship host (×2 and up, defined below). In reference rooms they
**add up**: each adds its bonus to ×1, so a full country with a ×2 championship
pays ×3, and a festival on top pays ×4. The total is capped at ×10. Prototype rooms
apply only the single largest modifier, and none to a Landmark.

> **Prototype balance question.** A prototype Landmark (4.0 × L, no modifier)
> earns less than a Hotel in a full country (5.6 × L) or a hosted Hotel (up to
> 14 × L), so upgrading can lower rent; its only gain is buyout immunity. Reference
> rooms remove the Landmark and protect the Hotel instead.

**Resorts:** price 200,000, no building. Rent per resort by resorts owned:
1 → 25,000, 2 → 50,000, 3 → 100,000, 4 → 200,000 (prototype: 50,000 / 100,000 /
200,000, with four paying like three; rooms before rules version 8 also pay four
like three). Four resorts are also an instant win when that condition is on.
Resorts cannot receive festivals in new matches; saved reference rooms retain
their resort festivals and doubled rent. Resorts are not cities: they
cannot be bought out, hosted, targeted by Earthquake or Land Swap, or upgraded. The
only ways a resort changes hands are buying it while unowned and its owner selling
it to the bank.

## Corners and special tiles

- **Start:** collect salary when passing or landing (once per crossing, see laps
  above). A clockwise landing exactly on Start pays 150% of the salary from rules
  version 13, so Grand Tour collects it too; saved rooms before that pay it flat.
  From rules version 15 (`startExtraRoll: true`) the active player whose pawn
  **stops** on Start also rolls again, whether dice or a card brought it there
  (Grand Tour, Tailwind, or a Detour on the legacy board). Crossing Start gives no
  roll. It is one extra roll at most: a double that lands on Start does not add a
  second one. It does not depend on `extraRollOnDouble`, and like Roll Again it
  leaves the count of consecutive doubles as it is, so a third double in the turn
  still leads to the Island. The roll decision carries `again: "start"` so the
  interface can say why. Rooms through version 14 end the turn there.
- **Island:** landing here, a "go to Island" effect, or a third consecutive double
  sends the pawn to tile 8 with `islandTurns = 0` and **ends the turn immediately**,
  forfeiting any pending doubles roll; it does not pass Start or resolve Island
  again. At the start of each trapped turn, the player chooses one of:
  - **Pay 200,000** (prototype: 100,000; legal only with enough cash): released,
    then a normal roll. A double on that roll grants the usual extra roll.
  - **Escape roll** (free; also the timeout default): a double releases the pawn and
    those same dice move it - there is no second roll, and an escape roll never
    grants an extra roll. A non-double increments `islandTurns` and ends the turn
    without moving.
  - **Escape card** (when held): consume it for a free release, then take a normal
    roll. Its doubles follow the normal extra-roll rule. This retained Chance card
    exists only in new rules-version-9 rooms; saved rooms keep their original deck.

  After the third failed escape roll (`islandTurns = 3`; prototype: the second)
  the player is released on the spot; their next turn is a normal turn.
- **Championship:** there is one host on the board at a time, shared by all
  players. A player landing here who owns a city may host it in one of their
  cities, or pass. Renewing it on its current city is free; moving it to another
  city costs 50,000. The first championship is ×2, and every hosting adds ×1, up to
  ×10, whether it stays or moves. The championship stays on its city when that city
  is bought out, swapped, sold or returned by a bankruptcy. A timed-out choice
  renews a host the player already owns and otherwise passes.
  *Prototype rooms:* hosting is free and mandatory when the player owns a
  non-Landmark city; a new host restarts at ×2, the same host gains ×1 up to ×5,
  and an upgrade to Landmark, a change of owner or a sale clears the host.
- **World Tour:** landing here **ends the turn immediately**, forfeiting any pending
  doubles roll, and gives that player a travel option for their next turn. At its
  start they may pay 50,000 (legal only with enough cash) to travel clockwise to an
  unowned city or resort or to one of their own properties (rules versions 4–5:
  their own only when none is free; prototype: any other tile), resolving the
  destination normally. A destination
  behind World Tour is reached by continuing round the board, so that flight
  passes Start and pays the salary. Otherwise, or on timeout, they roll normally.
  The option expires after that choice. A World Tour move neither counts as a dice
  roll nor creates a doubles bonus.
- **Tax:** pay 10% of your total invested property value, rounded up. Cash is
  never taxed, so a player with little cash and many buildings can owe more than
  they hold. There is no minimum (prototype: 50,000).
- **Chance:** draw uniformly from the remaining cards in a 36-card deck (rules
  version 9: 17 cards; older rooms: 16), without replacement. When its draw pile is empty, discarded cards form the next draw
  pile; held keep cards remain unavailable.

### Payment, rent, buyout, and insolvency

1. Resolve each mandatory payment in full before offering an optional action. Rent
   is the property's current base rent with its applicable one modifier; resorts use
   the resort-rent table and have no modifier.
2. After paying rent on an opponent's city below the Hotel (prototype: below the
   Landmark), the visitor may buy it out once. A buyout costs
   `2 × invested value`, paid directly to the current owner. The city, its level,
   and its invested value then transfer to the buyer. It is legal only if the buyer
   can pay without going negative. The championship stays on a bought-out city
   (prototype: the transfer clears it). Resorts cannot be bought out, and neither can a
   city under a Shield from rules version 17: its visitor pays the rent and sees neither
   an offer nor a notice. From rules
   version 8 the buyer may then build on the city at once, under the usual limits
   (two houses before a first completed lap, three after, and the Hotel on a
   three-house city once the first lap is complete); earlier rooms wait for a
   later landing.
   A visitor who cannot afford the buyout after rent gets no offer; every player
   instead sees a public notice, and the visitor how much is missing. The same
   notice replaces the purchase offer on a free city or resort whose land the
   player cannot pay for.
3. Cash may become negative only after a mandatory payment. This immediately opens
   a forced-sell phase. The debtor may sell any owned cities or resorts to the bank;
   each sale returns 100% of that property's invested value (prototype: 50%,
   rounded down) and resets it to unowned Land. They may sell in any order. From
   rules version 14 the phase does not close the moment the debt clears: a
   solvent seller may keep selling as many properties as they like and ends the
   phase themselves by declining, which resumes the interrupted resolution.
   In those rooms they may also select several properties and sell them together
   with one confirmation. All of them are sold, even if the first already covers
   the debt, with the same result as selling them one by one in that order. A bot
   chooses the same properties as before and names them all at once too.
   Rooms through version 13 close the phase as soon as cash reaches zero, so they
   keep selling one property at a time.
4. If selling every property they own could not bring cash back to zero, the engine
   skips the forced-sell decision and the player is bankrupt immediately; otherwise
   they are bankrupt if cash is still negative once no properties remain. A bankrupt
   player's remaining property is returned to the bank, their held keep-cards are
   discarded, and they are removed from turn order. Their negative balance is set
   to zero: the bank absorbs that amount, and the bankruptcy event records it as
   `writtenOff` so that money conservation (player cash + bank ledger) still holds.
   From rules version 16 (`debtLimitedToAssets: true`) a debt to another player is
   paid with what the debtor has left: their cash and the sale price of all their
   properties, which the bank takes back. The creditor receives exactly that, even if
   it is nothing, and no property. `PlayerBankrupt.debt` holds what was owed and what
   was paid, and `writtenOff` is then the sale price of the properties. A debt to the
   bank changes nothing for anyone else.
   Rooms through version 15 pay the creditor in full: the bank adds what the bankrupt
   player could not pay. Both are deliberately simple and prevent debt cascades from
   making games unwinnable.

## Turn flow

```mermaid
flowchart TD
  S[Turn starts] --> I{On Island?}
  I -- yes --> IE{Pay the fare or escape roll?}
  I -- no --> WT{World Tour pending?}
  WT -- yes --> TR{Pay 50 to travel?}
  WT -- no --> R[Roll 2d6]
  IE -- pay --> R
  IE -- "escape: double" --> M
  IE -- "escape: non-double" --> E
  TR -- travel --> M
  TR -- roll --> R
  R --> TD{3rd consecutive double?}
  TD -- yes --> ISL[Go to Island] --> E
  TD -- no --> M[Move pawn, pay salary if crossing Start]
  M --> T{Tile}
  T -- unowned city/resort --> B[Offer purchase + builds]
  T -- own city --> U[Offer upgrade / landmark]
  T -- "opponent city/resort" --> P[Rent card offer → pay rent → buyout offer if city below the protected level]
  T -- "Island / World Tour" --> E
  T -- other --> X[Resolve tile/card]
  B & U & P & X --> D{Cash negative?}
  D -- yes --> SELL[Forced sell phase → bankrupt if still negative]
  D -- no --> W{Win condition?}
  SELL --> W
  W -- yes --> END[Game over]
  W -- no --> DB{"Extra roll earned? (dice double but not escape roll, stop on Start, or Roll Again; turn not ended)"}
  DB -- yes --> R
  DB -- no --> E[End turn]
```

The turn also ends immediately whenever a card or tile sends the pawn to Island or
lands it on World Tour, even in the middle of a doubles streak.

## Win conditions and standings

1. **Last standing** - every other player is bankrupt.
2. **Triple Monopoly** - own every city of any 3 countries; enabled by default, configurable.
3. **Line Monopoly** - own every city and resort on one side; enabled by default, configurable.
4. **Resort Monopoly** (shown as "beaches" in the interface) - own all 4 resorts; disabled by default, a room option (saves made before the option keep it enabled).
5. **Time limit / round cap** - highest net worth (cash + invested value) wins;
   disabled when the duration is ∞.

Check instant wins after any change of ownership (purchase, buyout, Land Swap, sale)
and after any forced-sell or bankruptcy phase has completed, never while a
mandatory payment or decision is pending. If one change satisfies an instant
condition for several players at once (Land Swap can complete a monopoly on both
sides), the active player wins; otherwise the first such player in `turnOrder`
after the active player. For that winner, the reported win kind is the first
satisfied condition in the list above. A line contains every city and resort
strictly between its two corner tiles; corners, Chance, and Tax never count toward
line ownership.

**Standings** (used for the game-over screen, `placement`, and ratings): the winner
is first. Remaining non-bankrupt players follow, ranked by net worth, then cash,
then number of resorts, then earliest position in `turnOrder` from the randomly
selected starter.
Bankrupt players come last, the most recently eliminated first. At the round limit
the same ordering picks the winner, so every match has exactly one winner.

Instant wins are the dramatic core: they force players to buy out opponents'
properties to *block* a monopoly, which is where the tension comes from.

## Chance deck (36 cards)

Rules version 10 holds 36 cards: the twenty-five below, with extra copies of bad
cards (Parking Fine, Audit, Charity, Detour and Stranded ×3; Gift ×2), so bad
cards make up 18 of 36 draws, exactly half. Fan Trip stays a rare single copy. Bad cards are those that cost the drawer
(`BAD_CHANCE_CARDS`); the in-game card shows them on a red band, good cards
on a pink one. Version-9 rooms keep sixteen single cards plus Escape, a 3-tile
Detour and a 10% Audit, and never draw the cards marked v10; older rooms also
lack Escape.

| Card | Effect | Keep? |
| --- | --- | --- |
| Grand Tour | Advance to Start, collect the landing salary and roll again (before v15: no extra roll) | |
| Stranded | Go to Island | |
| Jet Set | Move to World Tour | |
| Stadium Call | Move to Championship | |
| Windfall | Collect 150,000 | |
| Parking Fine | Pay 100,000 | |
| Birthday | Collect 50,000 from every other non-bankrupt player | |
| Audit | Move clockwise to the Tax office and pay its tax there (before v9: pay 10% of your cash, rounded up) | |
| Guardian Angel | Cancel one rent payment | ✅ |
| Coupon | Halve one rent payment | ✅ |
| Earthquake | Downgrade one opponent building by 1 level, Hotels included (prototype: not Landmarks) | |
| Land Swap | Optionally choose an opponent city; exchange it with your eligible city of lowest land price (not Hotels; prototype: not Landmarks) | |
| Detour | Roll one die and move back that many tiles (before v9: 3 tiles) | |
| Contractor | Upgrade one of your cities by 1 level for free | |
| Rescue Boat | A rescue boat calls at the Island and everyone stuck there leaves | |
| Charity | Give 100,000 to the poorest player | |
| Escape | Leave the Island for free at the start of your trapped turn, then roll normally (v9) | ✅ |
| Tailwind | Roll one die and move forward that many tiles (v10) | |
| Power Cut | An opponent's city earns no rent until its owner next passes Start (before v15: 3 more times); a new owner restores it (v10) | |
| Forced Sale | An opponent's property returns to the bank and its owner gets the sale refund; a Hotel only loses its top level, refunded the same way (v10) | |
| Shield | One of your properties cannot be bought out or targeted by an Earthquake, a Power Cut, a Forced Sale or a Land Swap until you have passed Start 3 more times (before v17: it absorbs the next of those cards, then breaks, and blocks no buyout) (v10) | |
| Patron | One of your cities gains a level; the opponent with the most cash pays the bank for it (v10) | |
| Fan Trip | Move clockwise to the championship's host city and resolve it there; no effect without a host. One copy only (v10) | |
| Gift | Give one of your cities below the Hotel, buildings included, to the opponent with the least cash; no decline (v10) | |
| Roll Again | Roll the dice again after this card; it does not add to a doubles roll (v10) | |

### Chance resolution details

- Drawn, non-keep cards resolve immediately, then enter the discard pile. Keep cards
  leave the deck until used; a player can hold at most one Guardian Angel, one
  Coupon and one Escape card. Escape is added only when `escapeCard: true`, frozen
  in new rules-version-9 rooms; saved decks and Rescue Boat's immediate effect remain
  unchanged. When used, kept cards enter the discard pile. When the draw pile is empty, its
  discard pile replenishes it; held cards remain out of the draw. Each live draw
  uses fresh cryptographic rejection sampling, including from previously saved
  seeded decks. Seeded simulations shuffle on refill and remain reproducible.
- A movement card moves and resolves its destination as though the pawn landed there.
  It cannot grant a doubles roll, but a pawn it stops on Start rolls again from
  rules version 15. Grand Tour, Jet Set, and Stadium Call move
  **clockwise** along the board, so the lap rule applies: Grand Tour always pays
  salary once and counts a lap, and Stadium Call drawn on tile 19 goes all the way
  round and does too. (The client walks the pawn along that clockwise path, faster
  on a long move.) Tailwind moves clockwise and pays Start when it passes it.
  Detour moves counter-clockwise and never pays Start, even when it lands on
  Start (it cannot reach Start on the current board). The die of Detour and Tailwind is rolled with the draw, from the same
  live Chance entropy as the draw itself, and shown on the card. Jet Set ends the turn on World Tour, and Stranded sends the
  pawn to Island; both use those tiles' rules.
- A card with no legal target (or no legal effect) does nothing and is discarded. From
  rules version 17 (`unusableCardPay: true`) the bank pays the drawer 100,000
  (`CHANCE_AMOUNTS.unusableCard`) when that card would have helped them: Contractor,
  Patron, Shield, Earthquake, Power Cut, Forced Sale and Land Swap. Gift and Fan Trip,
  which cost their drawer, Rescue Boat and a second copy of a kept card pay nothing.
- From rules version 17 (`shieldRule: "laps"`) a Shield lasts until its owner's lap count
  has grown by `CHANCE_AMOUNTS.shieldLaps` (3), however many attacks are drawn meanwhile.
  A shielded property is not a legal target, so an attacker chooses another one, or is
  paid for a card without a target. The rent does not change. A property that is sold,
  given or swapped by its owner loses its Shield. Raising a new Shield needs a property
  that has none.
- Guardian Angel is offered after a rent amount is known and before it is paid; it
  reduces that rent to zero. Coupon is offered at the same time and halves the rent,
  rounded up. At most one of these cards may be used for a single rent payment.
- Earthquake targets an opponent's House or Hotel; its invested value drops
  with its level (no refund). Land Swap targets an opponent city below the Hotel
  (prototype: below the Landmark) whose land price is no greater than the drawer's
  cheapest such city; the engine exchanges it with that cheapest city. Each city
  keeps its current level, and therefore its invested value, as it changes owner.
  The drawer may decline the swap. This preserves a single-tile target decision.
  The championship stays on its tile (prototype: a swapped host is cleared).
- Contractor targets one of the drawer's non-Landmark cities and raises it exactly
  one legal level for free (Hotel still requires a completed lap, and a room that
  allows Hotels); the free level
  counts toward invested value. It cannot create a Landmark, so a Hotel is not a
  legal target. Rescue Boat clears Island status without moving pawns.
- Birthday payments resolve one payer at a time in `turnOrder`, and each payer may
  enter forced selling before the next payer is charged. Charity chooses the
  non-bankrupt player with the lowest cash, excluding the drawer; ties use earliest
  position in `turnOrder`. If no other player remains, it has no effect.

"Keep" cards are held as described above; the engine prompts to use them only when
they are legal and relevant.

## Dice

- Uniform 2d6 from server-injected entropy. A double on a normal roll (including the roll
  after paying to leave Island) grants another roll after the current landing is
  fully resolved, unless that landing ended the turn (Island, World Tour). Island
  escape rolls never grant one. A third consecutive double sends the player to
  Island instead of moving; the counter resets whenever the turn ends.
  The room option `tripleDoubleToIsland` (default on; missing on older saves counts
  as on) can switch this off: the third double then moves normally.
- **No biased power gauge.** The user explicitly requires genuinely random dice.
  Holding a button, account history, spending, cosmetics, or bot difficulty must
  never change the dice distribution. Holding the roll button makes the dice fly
  higher and nothing else: the server draws them without looking at the power.

## Timers (defaults)

| Decision | Time | Timeout default |
| --- | --- | --- |
| Roll (incl. Island pay-or-escape, World Tour travel-or-roll) | 10 s | Auto-roll (escape roll on Island, no travel on World Tour) |
| Buy / build / buyout | 15 s | Decline |
| Choose host / card target | 15 s | Deterministic legal default (a paid championship: renew your own host, otherwise pass) |
| Forced sell | 30 s | Sell cheapest properties until solvent, then decline |

A room replaces these times with its own "Decision timer", from 10 to 60 seconds: 30 at
first, or 60 in a room that a television opens (`TELEVISION_DECISION_SECONDS`), where
players look up at the board, then down at their phone.

Animation time is added on top of these. The engine computes each decision's
`deadline` as `now + decision time + animationBudget(events)`, from timing config in
`shared/board` (see [ARCHITECTURE.md](ARCHITECTURE.md#timers-and-disconnects)).

Timeout defaults must be rules, not an opaque "best move" heuristic: a timed-out
World Tour is declined; a Championship chooses the eligible city with the highest
current rent (then lowest tile). Earthquake targets the opponent city with the
highest current rent, and Contractor targets the city with the greatest next-level
base-rent increase (each then breaks ties by lowest tile). A timed-out Land Swap or
keep-card prompt declines. A timed-out forced sell chooses the lowest refund first,
then lowest tile, and repeats until the player is solvent or bankrupt; it never
spends the optional part of the phase, so an expired solvent sale simply ends.

These defaults are deterministic from public state and are what `applyTimeout`
applies to a **human** seat whose decision timer expires, whether that player is
connected or inside the disconnect grace period. **Bot** seats never time out: they
act through `botAction` at their difficulty. A disconnected human seat becomes a
bot seat at the match's frozen room default (Medium for unmarked saves) when its
grace period ends, until the player reconnects.

A player counts as absent once that grace has ended, or when they are connected but
let two or more of their decisions in a row expire, over at least a minute, without a
click or a key. Their own screen asks whether they are still there from the first one.
An agreed pause starts this count over. The leader may
then give the place to a friend. A present player never loses their place: any sign
of life clears the mark, up to the moment of the change. When the leader is absent,
the next person clockwise with their own device leads the room.

Opening the pause menu in a match with one human immediately pauses play. In a
match with multiple humans, any non-bankrupt human may request a pause; every
non-bankrupt human must accept, including local players sharing one screen and
temporarily disconnected humans. The requester agrees automatically. Play keeps
running during the 30-second vote; a refusal or expiry cancels it. The whole room
can request a multiplayer pause only once every five minutes, whether accepted,
declined or expired. Bots and spectators never vote.

A confirmed pause freezes decisions, bot moves and the match clock. Any eligible
human can resume; the engine adds the paused duration to both deadlines so every
remaining second is preserved. A pause that cuts a roll, a walk or a card short
also gives back what was already shown of it, 8 seconds at most, because the screen
plays it again from its beginning. Bots wait for it too. Closing the solo menu resumes; closing a multiplayer
menu merely returns to the paused board. When the last connected player goes, whether
they quit or only disconnected, the match pauses by itself at once: alone against bots,
that is as soon as the player is gone. If somebody is back in less than a minute, after a
reload or with a phone that was locked, it goes on by itself with the time that was left,
and so does an open vote. After that the match waits seven days for its players, with all
that time, and the first one back resumes it. A pause that players asked for never ends
by itself. While one player is still connected, those who are gone have a minute before a
bot plays for them.

## Bot difficulty

The room setting chooses the default for new bots. The leader can select each
bot's level on its lobby card, and each choice freezes when the match starts.
Temporary bots replacing disconnected humans use the frozen room default. The
welcome screen and room settings show the default; lobby cards and the match HUD
show each bot's own level. Saved bots without their own `botDifficulty` fall back
to the saved room default, or Medium when neither marker exists.

- **Easy:** uses Medium's cash reserve and normally constructs and buys out.
  Occasional public-state lapses choose one fewer construction level, postpone a
  single-step upgrade or miss a buyout opportunity. The cycle uses the round, seat
  and tile modulo four; it never reads private entropy or changes dice.
- **Medium:** retains the existing development and buyout policy with a simple
  cash margin.
- **Hard:** uses public-state heuristics for monopolies, instant wins, blocking,
  probable next-roll rent exposure and the strategic loss of a forced sale.

All levels use the same authoritative rules, legal actions and random sources.
Hard neither knows future dice nor reads the private deck. It is a strategic
heuristic, with no claim of human-level play or guaranteed victory. Bots build like
players at every level. The proposal and reproducible comparison live in
[BOT_DIFFICULTY.md](BOT_DIFFICULTY.md).

## Engine contract

```ts
// src/shared/engine/index.ts
// GameState = PublicState + server-only fields (PRNG state, remaining deck).
type EngineContext = {
  readonly now: number;
  readonly dice?: readonly [number, number];
  readonly chanceEntropy?: readonly number[]; // fresh server uint32 words in live play
};
export function createGame(config: GameConfig, seats: SeatInfo[], seed: number, ctx: EngineContext): { state: GameState; events: GameEvent[] };

export function applyAction(
  state: GameState,
  seat: Seat,
  action: Action,
  ctx: EngineContext,
): { ok: true; state: GameState; events: GameEvent[] } | { ok: false; error: RuleError };

export function applyTimeout(state: GameState, ctx: EngineContext): { state: GameState; events: GameEvent[] };

export function applyEvent(state: PublicState, event: GameEvent): PublicState; // pure reducer, used by server and client

export function toPublic(state: GameState): PublicState; // strips secrets; this is the snapshot

export function legalActions(state: PublicState, seat: Seat): Action[]; // drives UI buttons and bots

export function botAction(state: PublicState, seat: Seat, difficulty?: BotDifficulty): Action;
```

`applyAction`, `applyTimeout`, and `createGame` decide *what happens* and emit
events; every change to public state is then made by folding those events with
`applyEvent`. The client uses the same reducer to advance `serverState` and the
Director's `viewState`, so both sides agree by construction. Two rules keep that
true:

- **Events are complete.** The reducer never re-derives a rule (it doesn't compute
  rent, laps, or hosts); every public change is carried by some event field.
- **Each money movement appears in exactly one event.** Events with a dedicated
  amount (`SalaryPaid`, `PropertyBought`, `PropertyUpgraded`, `RentPaid`,
  `BoughtOut`, `PropertySold`) are not duplicated by `MoneyTransferred`, which is
  only for movements without their own event (tax, card effects, Island and World
  Tour fees).

`SalaryPaid.amount` is the single accounting input: the reducer adds it to the
player's existing cash and subtracts it from the bank ledger. The redundant
absolute `cash` field remains on the wire for previously opened clients and
stored-event compatibility; the current reducer ignores it. This adopts only the
salary-calculation improvement from PR #12 into the complete prototype engine.

Property test: for any action sequence,
`toPublic(next) == events.reduce(applyEvent, toPublic(prev))`.

`PublicState.pending` describes exactly which seat must decide what (e.g.
`{ kind: "buy", seat: 2, tile: 13, maxLevel: 2 }`), so the UI never guesses whose turn
it is or what's allowed. The engine must expose the legal target set for every
choice; neither the UI nor a bot may infer it from board state.

## Balancing with the simulator

`tools/sim` runs thousands of bot-vs-bot games in Node using the same engine. Track:

- Median and p90 game length (target: 14–18 rounds median, few games hitting the limit).
- Win condition mix (target: bankruptcies and monopolies both common; round-limit wins < 25%).
- Seat advantage (first player win rate should be within ±3% of fair share).
- Termination: no game ever exceeds the round limit or loops.
- Money conservation: player cash + bank ledger (including bankruptcy `writtenOff`)
  is unchanged by every event. Separately, the bank's own account
  (`bankReceived`, `bankPaidOut`) counts only salaries and money that taxes,
  fees, fines and cards move between players and the bank; property purchases,
  building, sales and written-off debts stay out of it. The Debug settings tab
  shows the account.
- Per-condition instant-win rates. Resorts can't be bought out, so one resort can
  block Resort Monopoly and its side's Line Monopoly for good; if either rate is
  near zero, revisit that rule.
- Prototype rooms: Landmark build rate and rent earned per Landmark vs.
  monopoly or hosted Hotels (see the balance question under Economy).

Change one parameter at a time and commit the sim output alongside the config change.
`pnpm sim -- --rules prototype|reference --rounds N` selects the rule set and round
cap; `--no-hotels` plays rooms whose leader turned Hotels off. The reference rules were adopted together at the user's request; their
20-round and 60-round results are in `tools/sim/reference.json`.

`--difficulty easy|medium|hard` selects one policy for all simulator seats.
`--players 3 --levels easy,medium,hard` rotates the supplied policies across
seats for comparison; `--seed-start N` selects the first deterministic seed.
Report interpretation must account for repeated levels, such as two Medium bots
in a four-player run. See [BOT_DIFFICULTY.md](BOT_DIFFICULTY.md) and
`tools/sim/bot-difficulty.json` for the current comparison and its limits.

### Table size

The 32-tile board stays the same for eight players: 28 cities and resorts still give
everyone something to own, and a second board would split the prices, art and saved
rooms. Simulated bot matches with the default two-hour limit (300 per size, version
15) give this estimated length:

| Players | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Median minutes | 37 | 48 | 62 | 74 | 86 | 103 | 115 |

At eight players about 45% of matches reach the time limit and are decided on net
worth, so a large table that wants a knock-out finish should pick a longer duration
or ∞. These are bot matches; people take longer to decide.

## Modes (roadmap)

- **Private room** (friends, room code, bots optional) - implemented in this prototype.
- **Quick match** (2p / 4p, matchmaking) - Phase 4.
- **Ranked** (rating per mode) - Phase 7.
- **2v2 teams** (shared win conditions, can't pay rent to teammates) - Phase 7.
