import type { ReactNode } from "react";
import {
  BAD_CHANCE_CARDS,
  type GameEvent,
  type PublicState,
  type Seat,
} from "../../../shared/engine/index.js";
import { useDirector } from "../../director/director.js";
import { ofName, translate as t, useLocale } from "../../i18n.js";
import { money, playerStyle, tileName } from "../board-display.js";
import type { Card } from "../CardArt.js";
import { cardReach, describeCardNews } from "../card-news.js";
import { cardName, describeCard } from "../chance-display.js";
import { describeAim, describeSale } from "../choice-news.js";
import DiceFaces from "../DiceFaces.js";
import DrawnCard from "../DrawnCard.js";
import { eventText } from "../game-log.js";
import type { Mood } from "../PawnPortrait.js";
import PlayerAvatar from "../PlayerAvatar.js";
import RollDice from "../RollDice.js";
import type { Beat } from "./pace.js";

/** One moment of the match, as the phone tells it. */
type Scene = {
  /** Who it happens to. */
  readonly seat: Seat;
  readonly mood?: Mood;
  readonly art?: ReactNode;
  readonly title: string;
  readonly fact?: string;
  readonly tag?: string;
  /** What this player gains or loses. */
  readonly amount?: number;
};

/**
 * What the television shows at this very moment, in a few words: the phone
 * never tells the end of a throw or a walk before the board has.
 */
export default function ControllerStory({
  beat,
  seats,
}: {
  beat: Beat;
  /** The seats played on this phone. */
  seats: readonly Seat[];
}) {
  useLocale();
  const { reducedMotion } = useDirector();
  const scene = sceneOf(beat, seats, reducedMotion);
  if (!scene) return null;
  const { seat, mood, art, title, fact, tag, amount } = scene;
  return (
    <section
      className="ctl-story"
      data-event={beat.event.type}
      data-revealed={beat.revealed}
      style={playerStyle(seat)}
      role="status"
      key={beat.id}
    >
      <div className="ctl-story-art">
        {art ?? <PlayerAvatar seat={seat} mood={mood} />}
        {tag && <span className="toy-tag ctl-story-tag">{tag}</span>}
      </div>
      <h2>{title}</h2>
      {amount !== undefined && amount !== 0 && (
        <strong className="ctl-amount" data-gain={amount > 0}>
          {amount > 0 ? "+" : "-"} {money(Math.abs(amount))}
        </strong>
      )}
      {fact && <p>{fact}</p>}
    </section>
  );
}

const cardArt = (name: Card, roll?: number) => (
  <span className="ctl-story-card">
    <DrawnCard card={name} roll={roll} />
  </span>
);

function sceneOf(
  { event, context, revealed }: Beat,
  seats: readonly Seat[],
  still: boolean,
): Scene | null {
  const state = context.next;
  // "You" is nobody when several people hold the same phone.
  const me = seats.length === 1 ? seats[0] : null;
  const name = (seat: Seat) =>
    state.players.find((player) => player.seat === seat)?.name ??
    t("Un joueur", "A player");
  switch (event.type) {
    case "GameCreated": {
      const seat = event.state.activeSeat;
      return revealed
        ? {
            seat,
            mood: "joy",
            title:
              seat === me
                ? t("Vous commencez !", "You go first!")
                : t(`${name(seat)} commence !`, `${name(seat)} goes first!`),
          }
        : {
            seat: seats[0] ?? seat,
            title: t("Qui commence ?", "Who goes first?"),
            fact: t("La roue tourne sur la télé.", "The wheel is spinning."),
          };
    }
    case "DiceRolled": {
      const total = event.dice[0] + event.dice[1];
      return {
        seat: event.seat,
        art: revealed ? (
          <DiceFaces dice={event.dice} seat={event.seat} />
        ) : (
          <span className="ctl-tumble" data-still={still || undefined}>
            <RollDice />
          </span>
        ),
        title: revealed
          ? `${total}`
          : event.seat === me
            ? t("Les dés roulent…", "The dice are rolling…")
            : t(
                `${name(event.seat)} lance les dés…`,
                `${name(event.seat)} rolls the dice…`,
              ),
        tag: revealed && event.isDouble ? t("Double !", "Doubles!") : undefined,
        fact: !revealed
          ? undefined
          : event.purpose === "escape" && !event.isDouble
            ? t("Pas de double.", "No doubles.")
            : event.seat === me
              ? undefined
              : name(event.seat),
      };
    }
    case "PlayerMoved": {
      const steps = event.steps ?? 0;
      const count = Math.abs(steps);
      const spaces = {
        fr: `${count} case${count > 1 ? "s" : ""}`,
        en: `${count} space${count > 1 ? "s" : ""}`,
      };
      const paid = context.salary?.event.amount;
      const who = name(event.seat);
      const mine = event.seat === me;
      const roll = state.lastRoll;
      const [one, two] = roll?.dice ?? [0, 0];
      return {
        seat: event.seat,
        // The dice are read while the pawn walks, not only while they lie still.
        tag:
          roll?.seat === event.seat && one + two === steps
            ? `${one} + ${two}`
            : undefined,
        title:
          steps === 0
            ? mine
              ? t("Vous changez de case", "You move to another space")
              : t(`${who} change de case`, `${who} moves to another space`)
            : steps > 0
              ? mine
                ? t(`Vous avancez de ${spaces.fr}`, `You move ${spaces.en}`)
                : t(
                    `${who} avance de ${spaces.fr}`,
                    `${who} moves ${spaces.en}`,
                  )
              : mine
                ? t(
                    `Vous reculez de ${spaces.fr}`,
                    `You move back ${spaces.en}`,
                  )
                : t(
                    `${who} recule de ${spaces.fr}`,
                    `${who} moves back ${spaces.en}`,
                  ),
        fact:
          paid === undefined
            ? undefined
            : t(
                `Salaire au passage du départ : ${money(paid)}`,
                `Salary for passing Start: ${money(paid)}`,
              ),
      };
    }
    case "CardDrawn": {
      const mine = seats.includes(event.seat);
      const reach = mine
        ? null
        : cardReach(event, state, context.upcoming, seats);
      const card = describeCard(event, state, context.upcoming);
      return {
        seat: event.seat,
        art: cardArt(event.card, event.roll),
        title: card.title,
        fact: mine
          ? card.short
          : describeCardNews(
              event,
              state,
              reach !== null && me !== null,
              context.upcoming,
            ),
        tag: mine && me !== null ? undefined : name(event.seat),
        mood: BAD_CHANCE_CARDS.includes(event.card) ? "shock" : "joy",
      };
    }
    case "MoneyTransferred": {
      if (event.reason === "Tax" && event.from !== null)
        return {
          seat: event.from,
          art: cardArt("Taxes"),
          title: t("Paiement des impôts", "Tax payment"),
          amount: -event.amount,
          fact: event.from === me ? undefined : name(event.from),
        };
      return moneyScene(event, state, seats, me, name);
    }
    case "RentPaid":
      return {
        seat: event.seat,
        mood: "sad",
        title:
          event.seat === me
            ? t(
                `Vous payez le loyer à ${name(event.owner)}`,
                `You pay rent to ${name(event.owner)}`,
              )
            : event.owner === me
              ? t(
                  `${name(event.seat)} vous paie un loyer`,
                  `${name(event.seat)} pays you rent`,
                )
              : t(
                  `${name(event.seat)} paie le loyer à ${name(event.owner)}`,
                  `${name(event.seat)} pays rent to ${name(event.owner)}`,
                ),
        // For everybody else it is simply an amount that changes hands.
        amount: event.owner === me ? event.amount : -event.amount,
      };
    case "SalaryPaid":
      return {
        seat: event.seat,
        mood: "joy",
        title: t("Salaire", "Salary"),
        amount: event.amount,
        fact: event.seat === me ? undefined : name(event.seat),
      };
    case "SentToIsland":
      return {
        seat: event.seat,
        mood: "shock",
        title:
          event.seat === me
            ? t("Vous partez sur l’île", "You go to the Island")
            : t(
                `${name(event.seat)} part sur l’île`,
                `${name(event.seat)} goes to the Island`,
              ),
        fact:
          event.reason === "triple-double"
            ? t("Trois doubles de suite.", "Three doubles in a row.")
            : undefined,
      };
    case "PurchaseUnaffordable":
      return {
        seat: event.seat,
        mood: "sad",
        title:
          event.seat === me
            ? t("Pas assez d’argent", "Not enough cash")
            : t(
                `${name(event.seat)} n’a pas assez d’argent`,
                `${name(event.seat)} doesn’t have enough cash`,
              ),
        fact:
          event.purchase === "buyout"
            ? t(
                `Pour racheter ${tileName(event.tile, state.config)}.`,
                `To buy out ${tileName(event.tile, state.config)}.`,
              )
            : t(
                `Pour acheter ${tileName(event.tile, state.config)}.`,
                `To buy ${tileName(event.tile, state.config)}.`,
              ),
      };
    case "CardAimed": {
      const news = describeAim(event, state, context.upcoming, seats);
      return {
        seat: event.seat,
        art: cardArt(event.card),
        title: news.title,
        fact: news.fact,
        tag: cardName(event.card),
      };
    }
    case "SaleConfirmed": {
      const news = describeSale(event, state, seats);
      return {
        seat: event.seat,
        art: cardArt("Sale"),
        title: news.title,
        fact: news.fact,
      };
    }
    case "PlayerBankrupt":
      return {
        seat: event.seat,
        mood: "dizzy",
        title:
          event.seat === me
            ? t("Vous êtes en faillite", "You are bankrupt")
            : t(
                `${name(event.seat)} est en faillite`,
                `${name(event.seat)} is bankrupt`,
              ),
      };
    default:
      return plainScene(event, state);
  }
}

/** Every other event has its line in the travel log. */
function plainScene(event: GameEvent, state: PublicState): Scene | null {
  const line = eventText(event, state);
  if (line === null) return null;
  const seat = "seat" in event && event.seat !== null ? event.seat : null;
  return {
    seat: seat ?? state.activeSeat,
    title: "",
    art: <span className="ctl-story-line">{line}</span>,
  };
}

function moneyScene(
  event: Extract<GameEvent, { type: "MoneyTransferred" }>,
  state: PublicState,
  seats: readonly Seat[],
  me: Seat | null,
  name: (seat: Seat) => string,
): Scene | null {
  const { from, to, amount } = event;
  const seat =
    to !== null && seats.includes(to) ? to : (from ?? to ?? state.activeSeat);
  const gain = seat === to;
  const mine = seat === me;
  const other = gain ? from : to;
  return {
    seat,
    mood: gain ? "joy" : "sad",
    title: gain
      ? mine
        ? other === null
          ? t("Vous recevez de l’argent", "You get money")
          : t(
              `Vous recevez de l’argent ${ofName(name(other))}`,
              `You get money from ${name(other)}`,
            )
        : t(`${name(seat)} reçoit de l’argent`, `${name(seat)} gets money`)
      : mine
        ? other === null
          ? t("Vous payez la banque", "You pay the bank")
          : t(`Vous payez ${name(other)}`, `You pay ${name(other)}`)
        : other === null
          ? t(`${name(seat)} paie la banque`, `${name(seat)} pays the bank`)
          : t(
              `${name(seat)} paie ${name(other)}`,
              `${name(seat)} pays ${name(other)}`,
            ),
    amount: gain ? amount : -amount,
  };
}
