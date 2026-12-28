import type { ReactNode } from "react";
import type {
  GameEvent,
  PlayerState,
  PublicState,
} from "../../shared/engine/index.js";
import { getProperty } from "../../shared/engine/index.js";
import { en, ofName, translate as t } from "../i18n.js";
import { levelName, money, PLAYER_TEXTS, tileName } from "./board-display.js";
import { cardName } from "./chance-display.js";
import Icon, { type IconName } from "./Icon.js";

/** The last lines of the travel log, latest first; older events are not written. */
export function latestLines(
  events: readonly GameEvent[],
  state: PublicState,
  count: number,
): { key: number; content: ReactNode }[] {
  const lines: { key: number; content: ReactNode }[] = [];
  for (let key = events.length - 1; key >= 0 && lines.length < count; key--) {
    const content = eventText(events[key], state);
    if (content !== null) lines.push({ key, content });
  }
  return lines;
}

/** One line of the travel log, or null for events that tell nothing new. */
export function eventText(
  event: GameEvent,
  state: PublicState,
): ReactNode | null {
  const name = (seat: PlayerState["seat"]) => (
    <strong
      className="journal-player"
      data-seat={seat}
      style={{ color: PLAYER_TEXTS[seat] }}
    >
      {state.players.find((player) => player.seat === seat)?.name ??
        t("Un joueur", "A player")}
    </strong>
  );
  /** Card effects name the hit city's owner, so everyone sees who was affected. */
  const owner = (tile: number) => {
    const seat = getProperty(state, tile)?.owner;
    return seat == null ? t("la banque", "the bank") : name(seat);
  };
  const entry = (icon: IconName, content: ReactNode) => (
    <>
      <span className="journal-icon" data-icon={icon}>
        <Icon name={icon} size={20} />
      </span>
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
            `lance ${event.dice[0]} + ${event.dice[1]} = ${event.dice[0] + event.dice[1]}`,
            en`rolls ${event.dice[0]} + ${event.dice[1]} = ${event.dice[0] + event.dice[1]}`,
          )}
          {event.isDouble && ` · ${t("Double !", "Doubles!")}`}
        </>,
      );
    case "DecisionOpened":
      // Doubles and the Roll Again card already have their own line.
      return event.pending.kind === "roll" && event.pending.again === "start"
        ? entry(
            "dice",
            <>
              {name(event.pending.seat)}{" "}
              {t(
                "s’arrête sur le départ et rejoue",
                "lands on Start and rolls again",
              )}
            </>,
          )
        : null;
    case "PropertyBought":
      return entry(
        "buy",
        <>
          {name(event.seat)}{" "}
          {t(
            `achète ${tileName(event.tile, state.config)} · ${money(event.amount)}`,
            en`buys ${tileName(event.tile, state.config)} · ${money(event.amount)}`,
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
            en`builds in ${tileName(event.tile, state.config)} · ${levelName(event.level)}`,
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
            en`buys out ${tileName(event.tile, state.config)} from`,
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
            en`sells ${tileName(event.tile, state.config)} · ${money(event.amount)}`,
          )}
        </>,
      );
    case "RentPaid":
      return entry(
        "people",
        <>
          {name(event.seat)}{" "}
          {t(
            `paie ${money(event.amount)} à`,
            en`pays ${money(event.amount)} to`,
          )}{" "}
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
            en`receives ${money(event.amount)} at Start`,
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
            en`draws “${cardName(event.card)}”`,
          )}
          {event.roll !== undefined &&
            t(` · dé ${event.roll}`, en` · die ${event.roll}`)}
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
            en`cuts the power in ${tileName(event.tile, state.config)}`,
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
            en`shields ${tileName(event.tile, state.config)}`,
          )}
        </>,
      );
    case "ShieldBroken":
      return entry(
        "shield",
        <>
          {t(
            `Le bouclier ${ofName(tileName(event.tile, state.config))}`,
            en`The shield on ${tileName(event.tile, state.config)}`,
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
            en`gives ${tileName(event.tile, state.config)} to`,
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
            en`swaps ${tileName(event.tile, state.config)} for ${tileName(event.otherTile, state.config)} with`,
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
            en`plays “${cardName(event.card)}”`,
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
    case "PlayerControlChanged":
      return event.control === "human"
        ? entry(
            "people",
            <>
              {name(event.seat)}{" "}
              {t("prend une place en cours de partie", "takes a seat mid-game")}
            </>,
          )
        : entry(
            "bot",
            <>
              {name(event.seat)}{" "}
              {t("est maintenant un bot", "is now played by a bot")}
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
              en`Championship in ${tileName(event.host.tile, state.config)} · rent ×${event.host.multiplier}`,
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
            en`pays ${money(event.amount)} to`,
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
