# Interface languages

The game is written in **French, English, German, Spanish and Italian**. On first visit
it uses the first of these in the browser's ordered preferences (`navigator.languages`),
accepting regional variants such as `en-GB`, `de-CH` and `es-MX`. If none is supported,
it checks `navigator.language`, then falls back to French. A valid locally saved choice
takes priority over browser detection; other stored values are ignored.

Choose the language in the settings, on the home page, in the lobby or from the pause
menu, and at the top of the 404 page. The preference is saved locally; it does not change
the room, rules, randomness, players or authoritative state. Players on different devices
can use different languages in the same match. The document's `lang` attribute follows
the choice. If browser storage is blocked, browser detection and manual switching still
work; a manual choice then lasts until the page reloads.

## Where the sentences are

French and English are written where they are used, side by side. The other languages have
one file each, `src/client/languages/<locale>.ts`, filed under the English sentence. Only
the players of a language fetch its file (about 30 kB), so the lobby stays light.

| To write | Use |
| --- | --- |
| A sentence in a component | `const { t } = useLocale()`, then `t("Fermer", "Close")` |
| A sentence outside a component | `translate("Fermer", "Close")` |
| A sentence with a value in it | ``t(`Louer ${city}`, en`Rent ${city}`)`` |
| A table read later | `words("Fermer", "Close")`, then `translate(...pair)` |

- The `en` tag files the sentence as `"Rent {0}"`, so a translation can move the value:
  `"{0} mieten"`. Without the tag the other languages would never find it.
- Both sentences are written out there, never chosen before: the check below reads them in
  the source.
- Write whole sentences. Two halves joined in the code cannot be put in another order.
  Give one and many their own sentences.
- One English sentence has one translation. When two places need different words in another
  language, make the English sentences differ.
- `LOCALES` in `src/client/locales.ts` holds each language's name and the `Intl` tag that
  writes its amounts, dates and times.

`pnpm check:languages`, also run by CI, reads every sentence of `src/client`. It fails for
one that a language lacks, that no page uses any more, or whose values differ. After a
change of an English sentence, move its three translations with it.

A sentence without a translation is shown in English. When a file cannot be fetched, the
language on screen stays, the choice is kept for the next page, and the picker asks to
reload.

## Adding a language

1. Add it to `LOCALES`, and to `CATALOGUES` in `src/client/i18n.ts`.
2. Copy a file of `src/client/languages/` and translate it; `pnpm check:languages` lists
   what is left.
3. Add it to `inLanguage` and `og:locale:alternate` in `index.html`, and to
   `e2e/language.ts` and `NEW_GAME` in `e2e/language-flow.spec.ts`.
4. Look at the lobby, a match, a phone and a television in it. Two lists run every
   language at each desktop size: `e2e/flat-board.spec.ts` and `e2e/lobby-seats.spec.ts`.

## Words

French says "vous". German, Spanish and Italian speak to a friend: du, tú, tu. Cities have
the name each language gives them. Keep to these words:

| English | German | Spanish | Italian |
| --- | --- | --- | --- |
| Room, room leader | Raum, Raumleitung | sala, líder de la sala | stanza, leader della stanza |
| Seat | Platz | plaza | posto |
| Chance card | Zufallskarte | carta Sorpresa | carta Sorpresa |
| Buy out | übernehmen | comprar al rival | rilevare |
| Net worth | Vermögen | patrimonio | patrimonio |
| Lap | Runde | vuelta | giro |
| Double | Pasch | dobles | doppio |
| Shield, power cut | Schild, Stromausfall | escudo, apagón | scudo, blackout |
| Championship | Meisterschaft | campeonato | campionato |
| World Tour | Weltreise | Vuelta al mundo | Giro del mondo |
| Start | Start | Salida | Partenza |
| Phone as a controller | Controller | mando | controller |

Labels in the match have little room: the turn beside a name ("Am Zug!", "Te toca",
"A te!") and the two words over the active player must stay about as short as in French.

## What is not translated

- Protocol identifiers and engine data. Board, construction and card names go through
  `tileName`, `levelName` and `cardName`; card instructions use engine amounts.
- Names chosen by players, and an unknown explanation sent by the server.
- The release notes, written in French and in English: other players read the English ones,
  under a line that says so.
- Card artwork, which holds no words.

Errors already displayed keep their text; subsequent errors use the current language.

## Tests

`src/client/i18n.test.ts` covers the catalogues: a value that moves, a missing sentence, a
file that fails, a choice changed before its file has come. `tools/ci/languages.test.ts`
covers the check. `e2e/language-flow.spec.ts` covers browser defaults and their order,
stored and blocked choices, the fetched file, the document language, keyboard sliders and a
real local match that switches language without changing credentials or opening another
socket.
