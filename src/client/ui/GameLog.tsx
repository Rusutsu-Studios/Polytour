import type { ReactNode } from "react";
import type {
  GameEvent,
  PlayerState,
  PublicState,
} from "../../shared/engine/index.js";
import { getProperty } from "../../shared/engine/index.js";
import { translate as t } from "../i18n.js";
import {
  levelName,
  PLAYER_COLORS,
  money as spaced,
  tileName,
} from "./board-display.js";
import { cardName } from "./chance-display.js";
import Icon from "./Icon.js";
import PlayerAvatar from "./PlayerAvatar.js";
import "./GameLog.css";

/** An amount never breaks from its unit at the end of a line. */
const money = (amount: number) => spaced(amount).replaceAll(" ", "\u00a0");

const playerName = (state: PublicState, seat: PlayerState["seat"]) =>
  state.players.find((player) => player.seat === seat)?.name ??
  t("Un joueur", "A player");

function eventText(event: GameEvent, state: PublicState): ReactNode | null {
  const name = (seat: PlayerState["seat"]) => (
    <strong
      className="journal-player"
      data-seat={seat}
      style={{ color: PLAYER_COLORS[seat] }}
    >
      {playerName(state, seat)}
    </strong>
  );
  /** Card effects name the hit city's owner, so everyone sees who was affected. */
  const owner = (tile: number) => {
    const seat = getProperty(state, tile)?.owner;
    return seat == null ? t("la banque", "the bank") : name(seat);
  };
  const entry = (
    icon: Parameters<typeof Icon>[0]["name"],
    content: ReactNode,
  ) => (
    <>
      <Icon name={icon} size={16} />
      <span className="journal-event-text">{content}</span>
    </>
  );
  switch (event.type) {
    case "DiceRolled":
      return entry(
        "dice",
        <>
          {name(event.seat)}{" "}
          {t(
            `lance ${event.dice[0]} + ${event.dice[1]} = ${event.dice[0] + event.dice[1]}${event.isDouble ? " · Double !" : ""}`,
            `rolls ${event.dice[0]} + ${event.dice[1]} = ${event.dice[0] + event.dice[1]}${event.isDouble ? " · Doubles!" : ""}`,
          )}
        </>,
      );
    case "PropertyBought":
      return entry(
        "buy",
        <>
          {name(event.seat)}{" "}
          {t(
            `achète ${tileName(event.tile, state.config)} · ${money(event.amount)}`,
            `buys ${tileName(event.tile, state.config)} · ${money(event.amount)}`,
          )}
        </>,
      );
    case "PropertyUpgraded":
      return entry(
        "build",
        <>
          {name(event.seat)}{" "}
          {t(
            `construit à ${tileName(event.tile, state.config)} · ${levelName(event.level)}`,
            `builds in ${tileName(event.tile, state.config)} · ${levelName(event.level)}`,
          )}
        </>,
      );
    case "BoughtOut":
      return entry(
        "buy",
        <>
          {name(event.seat)}{" "}
          {t(
            `rachète ${tileName(event.tile, state.config)} à`,
            `buys out ${tileName(event.tile, state.config)} from`,
          )}{" "}
          {name(event.previousOwner)} · {money(event.amount)}
        </>,
      );
    case "PropertySold":
      return entry(
        "sell",
        <>
          {name(event.seat)}{" "}
          {t(
            `vend ${tileName(event.tile, state.config)} · ${money(event.amount)}`,
            `sells ${tileName(event.tile, state.config)} · ${money(event.amount)}`,
          )}
        </>,
      );
    case "RentPaid":
      return entry(
        "people",
        <>
          {name(event.seat)}{" "}
          {t(`paie ${money(event.amount)} à`, `pays ${money(event.amount)} to`)}{" "}
          {name(event.owner)}
        </>,
      );
    case "SalaryPaid":
      return entry(
        "bank",
        <>
          {name(event.seat)}{" "}
          {t(
            `reçoit ${money(event.amount)} au départ`,
            `receives ${money(event.amount)} at Start`,
          )}
        </>,
      );
    case "CardDrawn":
      return entry(
        "journal",
        <>
          {name(event.seat)}{" "}
          {t(
            `tire « ${cardName(event.card)} »`,
            `draws “${cardName(event.card)}”`,
          )}
          {event.roll !== undefined &&
            t(` · dé ${event.roll}`, ` · die ${event.roll}`)}
        </>,
      );
    case "PropertyDowngraded":
      return entry(
        "build",
        <>
          {tileName(event.tile, state.config)} ({owner(event.tile)}){" "}
          {t("perd un bâtiment", "loses a building")}
        </>,
      );
    case "PowerCut":
      return entry(
        "build",
        <>
          {name(event.seat)}{" "}
          {t(
            `coupe le courant à ${tileName(event.tile, state.config)}`,
            `cuts the power in ${tileName(event.tile, state.config)}`,
          )}{" "}
          ({owner(event.tile)})
        </>,
      );
    case "ShieldRaised":
      return entry(
        "shield",
        <>
          {name(event.seat)}{" "}
          {t(
            `protège ${tileName(event.tile, state.config)}`,
            `shields ${tileName(event.tile, state.config)}`,
          )}
        </>,
      );
    case "ShieldBroken":
      return entry(
        "shield",
        <>
          {t(
            `Le bouclier de ${tileName(event.tile, state.config)}`,
            `The shield on ${tileName(event.tile, state.config)}`,
          )}{" "}
          ({owner(event.tile)}){" "}
          {t("bloque l’attaque de", "blocks the attack from")}{" "}
          {name(event.seat)}
        </>,
      );
    case "PropertyGiven":
      return entry(
        "people",
        <>
          {name(event.seat)}{" "}
          {t(
            `offre ${tileName(event.tile, state.config)} à`,
            `gives ${tileName(event.tile, state.config)} to`,
          )}{" "}
          {name(event.to)}
        </>,
      );
    case "PropertiesSwapped":
      return entry(
        "people",
        <>
          {name(event.seat)}{" "}
          {t(
            `échange ${tileName(event.tile, state.config)} contre ${tileName(event.otherTile, state.config)} avec`,
            `swaps ${tileName(event.tile, state.config)} for ${tileName(event.otherTile, state.config)} with`,
          )}{" "}
          {name(event.otherSeat)}
        </>,
      );
    case "CardUsed":
      return entry(
        "journal",
        <>
          {name(event.seat)}{" "}
          {t(
            `joue « ${cardName(event.card)} »`,
            `plays “${cardName(event.card)}”`,
          )}
        </>,
      );
    case "PlayerBankrupt":
      return entry(
        "bank",
        <>
          {name(event.seat)} {t("fait faillite", "goes bankrupt")}
        </>,
      );
    case "SentToIsland":
      return entry(
        "pin",
        <>
          {name(event.seat)} {t("séjourne sur l’île", "arrives on the island")}
        </>,
      );
    case "LeftIsland":
      return entry(
        "exit",
        <>
          {name(event.seat)} {t("quitte l’île", "leaves the island")}
        </>,
      );
    case "ChampionshipChanged":
      return event.host
        ? entry(
            "crown",
            t(
              `Championnat à ${tileName(event.host.tile, state.config)} · loyers ×${event.host.multiplier}`,
              `Championship in ${tileName(event.host.tile, state.config)} · rent ×${event.host.multiplier}`,
            ),
          )
        : null;
    case "MoneyTransferred":
      return entry(
        event.from === null || event.to === null ? "bank" : "people",
        <>
          {event.from === null ? t("La banque", "The bank") : name(event.from)}{" "}
          {t(
            `verse ${money(event.amount)} à`,
            `pays ${money(event.amount)} to`,
          )}{" "}
          {event.to === null ? t("la banque", "the bank") : name(event.to)}
        </>,
      );
    case "GameOver":
      return entry(
        "trophy",
        <>
          {name(event.winner)} {t("remporte la partie", "wins the game")}
        </>,
      );
    default:
      return null;
  }
}

interface JournalTurn {
  key: number;
  /** Whose turn it was; unknown for what came before the first turn read. */
  seat: PlayerState["seat"] | null;
  entries: { key: number; content: ReactNode }[];
}

/** The last forty things that happened, newest first, turn by turn. */
export function journalTurns(
  history: readonly GameEvent[],
  state: PublicState,
): JournalTurn[] {
  const turns: JournalTurn[] = [];
  let turn: JournalTurn = { key: -1, seat: null, entries: [] };
  for (const [key, event] of history.entries()) {
    const seat =
      event.type === "TurnAdvanced"
        ? event.activeSeat
        : event.type === "DiceRolled" && event.seat !== turn.seat
          ? event.seat
          : null;
    if (seat !== null) turn = { key, seat, entries: [] };
    const content = eventText(event, state);
    if (content === null) continue;
    if (turn.entries.length === 0) turns.push(turn);
    turn.entries.push({ key, content });
  }
  let left = 40;
  const newest: JournalTurn[] = [];
  for (const past of turns.reverse()) {
    if (left <= 0) break;
    const entries = past.entries.slice(-left).reverse();
    left -= entries.length;
    newest.push({ ...past, entries });
  }
  return newest;
}

export default function GameLog({
  history,
  state,
  ownPlayer,
}: {
  history: readonly GameEvent[];
  state: PublicState;
  ownPlayer: PlayerState | undefined;
}) {
  const turns = journalTurns(history, state);
  return (
    <div className="journal">
      {ownPlayer && ownPlayer.heldCards.length > 0 && (
        <p className="held-cards-note">
          {t(
            `Vos cartes : ${ownPlayer.heldCards.map(cardName).join(" · ")}`,
            `Your cards: ${ownPlayer.heldCards.map(cardName).join(" · ")}`,
          )}
        </p>
      )}
      {turns.map((turn) => (
        <section
          key={turn.key}
          className="journal-turn"
          aria-label={
            turn.seat === null
              ? undefined
              : t(
                  `Tour : ${playerName(state, turn.seat)}`,
                  `${playerName(state, turn.seat)}'s turn`,
                )
          }
        >
          {turn.seat !== null && <PlayerAvatar seat={turn.seat} />}
          <ol>
            {turn.entries.map((entry) => (
              <li key={entry.key}>{entry.content}</li>
            ))}
          </ol>
        </section>
      ))}
      {turns.length === 0 && (
        <p>{t("Lancez les dés pour commencer.", "Roll the dice to start.")}</p>
      )}
    </div>
  );
}
