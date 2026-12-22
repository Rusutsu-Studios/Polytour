import type { CSSProperties, ReactNode } from "react";
import {
  CHANCE_AMOUNTS,
  ECONOMY,
  getBoard,
  ruleEconomy,
  startLandingSalary,
} from "../../shared/board/index.js";
import {
  BAD_CHANCE_CARDS,
  type ChanceCard,
  chanceDeck,
  economyRule,
  getProperty,
  type PublicState,
  propertyRent,
  type Seat,
  taxDue,
  worldTourRule,
} from "../../shared/engine/index.js";
import { useLocale } from "../i18n.js";
import { money, PLAYER_COLORS, tileName } from "./board-display.js";
import CardArt from "./CardArt.js";
import Icon from "./Icon.js";
import "./SpaceCard.css";

// The board's own models, photographed as cut-out blocks; see docs/CARD_ART.md.
const PICTURES = import.meta.glob<string>("./space/*.webp", {
  eager: true,
  import: "default",
});

/** Three cards out of the deck; the last one lies on top. */
const FAN: readonly ChanceCard[] = ["Windfall", "Parking Fine", "Jet Set"];

type Fact = {
  readonly icon: Parameters<typeof Icon>[0]["name"];
  /** The figure or word to remember. */
  readonly value: string;
  /** What it stands for, in a few words. */
  readonly label: string;
};

function Facts({ facts }: { facts: readonly Fact[] }) {
  return (
    <ul className="space-facts">
      {facts.map((fact) => (
        <li key={`${fact.value}-${fact.label}`}>
          <span className="space-fact-icon">
            <Icon name={fact.icon} size={22} />
          </span>
          <span>
            <strong>{fact.value}</strong> <span>{fact.label}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** The rent multiplier climbs one step per edition; the current one is lit. */
function Ladder({ current, max }: { current: number | null; max: number }) {
  const { t } = useLocale();
  const first = CHANCE_AMOUNTS.initialHostMultiplier;
  const steps = Array.from(
    { length: max - first + 1 },
    (_, index) => first + index,
  );
  return (
    <ol
      className="space-ladder"
      aria-label={t("Loyer à chaque édition", "Rent at each edition")}
      style={{ "--steps": steps.length } as CSSProperties}
    >
      {steps.map((step) => (
        <li
          key={step}
          data-reached={current !== null && step <= current}
          aria-current={step === current ? "step" : undefined}
        >
          ×{step}
        </li>
      ))}
    </ol>
  );
}

/** What is true right now, under the rule. */
function Now({ color, children }: { color?: string; children: ReactNode }) {
  return (
    <p className="space-now">
      <span
        className="space-now-dot"
        style={color ? { backgroundColor: color } : undefined}
        aria-hidden="true"
      />
      <span>{children}</span>
    </p>
  );
}

/**
 * A space nobody can buy: its picture from the board, one line that says what
 * it does and the few figures to remember.
 */
export default function SpaceCard({
  state,
  seat,
  index,
}: {
  state: PublicState;
  seat: Seat | null;
  index: number;
}) {
  const { t } = useLocale();
  const { config } = state;
  const rules = ruleEconomy(economyRule(config));
  const kind = getBoard(config)[index].kind;
  const viewer = state.players.find((player) => player.seat === seat);

  const content = (() => {
    switch (kind) {
      case "start": {
        const landing = startLandingSalary(config.startSalary);
        const facts: Fact[] = [
          {
            icon: "arrow",
            value: `+${money(config.startSalary)}`,
            label: t("en passant", "for passing"),
          },
        ];
        if (config.startLandingBonus === true)
          facts.push({
            icon: "pin",
            value: `+${money(landing)}`,
            label: t("en vous y arrêtant", "for landing on it"),
          });
        if (config.startExtraRoll === true)
          facts.push({
            icon: "dice",
            value: t("Rejouez", "Roll again"),
            label: t("si vous vous y arrêtez", "when you land on it"),
          });
        return {
          rule: t("Votre salaire, à chaque tour.", "Your salary, every lap."),
          body: <Facts facts={facts} />,
        };
      }
      case "island": {
        const facts: Fact[] = [
          {
            icon: "dice",
            value: t("Un double", "Doubles"),
            label: t("aux dés", "on the dice"),
          },
          {
            icon: "bank",
            value: money(rules.islandReleaseFee),
            label: t("à la banque", "to the bank"),
          },
        ];
        if (config.escapeCard === true)
          facts.push({
            icon: "shield",
            value: t("Carte d’évasion", "Escape card"),
            label: viewer?.heldCards.includes("Escape")
              ? t("dans votre main", "in your hand")
              : t("si vous en avez une", "if you hold one"),
          });
        return {
          rule: t(
            "Coincé ici\u00a0? Pour repartir\u00a0:",
            "Stuck here? To leave:",
          ),
          body: (
            <>
              <Facts facts={facts} />
              <Now>
                {t(
                  `Libre d’office après ${rules.islandMaxFailedEscapes} lancers ratés`,
                  `Free anyway after ${rules.islandMaxFailedEscapes} failed rolls`,
                )}
              </Now>
            </>
          ),
        };
      }
      case "championship": {
        const host = state.championshipHost;
        const owner = host
          ? state.players.find(
              (player) => player.seat === getProperty(state, host.tile)?.owner,
            )
          : undefined;
        const facts: Fact[] =
          rules.championshipFee > 0
            ? [
                {
                  icon: "pin",
                  value: money(rules.championshipFee),
                  label: t("pour changer de ville", "to change city"),
                },
                {
                  icon: "reset",
                  value: t("Gratuit", "Free"),
                  label: t("dans la même ville", "in the same city"),
                },
              ]
            : [
                {
                  icon: "trophy",
                  value: t("Gratuit", "Free"),
                  label: t("à organiser", "to host"),
                },
              ];
        return {
          rule: t(
            "Installez-le dans une de vos villes\u00a0: le loyer grimpe à chaque édition.",
            "Host it in one of your cities: the rent climbs with every edition.",
          ),
          body: (
            <>
              <Ladder
                current={host?.multiplier ?? null}
                max={rules.maxHostMultiplier}
              />
              <Facts facts={facts} />
              {host ? (
                <Now color={owner ? PLAYER_COLORS[owner.seat] : undefined}>
                  {t("En ce moment\u00a0:", "Now:")}{" "}
                  <strong>{tileName(host.tile, config)}</strong>
                  {owner && (
                    <>
                      {" · "}
                      {owner.seat === seat ? t("vous", "you") : owner.name}
                    </>
                  )}
                  {" · "}
                  {t("loyer", "rent")} {money(propertyRent(state, host.tile))}
                </Now>
              ) : (
                <Now>
                  {t("Aucune ville pour l’instant", "No city hosts it yet")}
                </Now>
              )}
            </>
          ),
        };
      }
      case "world-tour": {
        const targets = !rules.travelToFreeProperties
          ? t(
              "Case libre, propriété à vous ou Départ",
              "Unowned space, your own property or Start",
            )
          : worldTourRule(config) === "free-and-own"
            ? t(
                "Vers une propriété libre ou à vous",
                "To an unowned property or one of yours",
              )
            : t(
                "Vers une propriété libre, sinon une à vous",
                "To an unowned property, or else one of yours",
              );
        return {
          rule: t(
            "Au prochain tour, choisissez votre destination.",
            "Next turn, choose your destination.",
          ),
          body: (
            <>
              <Facts
                facts={[
                  {
                    icon: "globe",
                    value: money(ECONOMY.worldTourFee),
                    label: t("pour vous envoler", "to fly"),
                  },
                  {
                    icon: "dice",
                    value: t("Gratuit", "Free"),
                    label: t("pour lancer les dés", "to roll instead"),
                  },
                ]}
              />
              <Now>{targets}</Now>
            </>
          ),
        };
      }
      case "chance": {
        const deck = chanceDeck(config);
        const bad = deck.filter((card) =>
          BAD_CHANCE_CARDS.includes(card),
        ).length;
        return {
          rule: t("Piochez une carte.", "Draw a card."),
          body: (
            <Facts
              facts={[
                {
                  icon: "check",
                  value: `${deck.length - bad}`,
                  label: t("bonnes cartes", "good cards"),
                },
                {
                  icon: "close",
                  value: `${bad}`,
                  label: t("mauvaises cartes", "bad cards"),
                },
              ]}
            />
          ),
        };
      }
      default: {
        const facts: Fact[] = [
          {
            icon: "bank",
            value: t(`${ECONOMY.taxPercent} %`, `${ECONOMY.taxPercent}%`),
            label: t("de vos investissements", "of what you invested"),
          },
        ];
        if (rules.minimumTax > 0)
          facts.push({
            icon: "lock",
            value: money(rules.minimumTax),
            label: t("au minimum", "at least"),
          });
        return {
          rule: t(
            "Terrains, maisons et hôtels\u00a0: tout compte.",
            "Land, houses and hotels all count.",
          ),
          body: (
            <>
              <Facts facts={facts} />
              {viewer && !viewer.bankrupt && (
                <Now color={PLAYER_COLORS[viewer.seat]}>
                  {t("Pour vous maintenant\u00a0:", "For you right now:")}{" "}
                  <strong>{money(taxDue(state, viewer.seat))}</strong>
                </Now>
              )}
            </>
          ),
        };
      }
    }
  })();

  return (
    <div className="space-card">
      <div className="space-picture" aria-hidden="true">
        {kind === "chance" ? (
          <div className="space-fan">
            {FAN.map((card) => (
              <CardArt key={card} card={card} />
            ))}
          </div>
        ) : (
          <img src={PICTURES[`./space/${kind}.webp`]} alt="" />
        )}
      </div>
      <div className="space-copy">
        <p className="tile-rule">{content.rule}</p>
        {content.body}
      </div>
    </div>
  );
}
