import { motion } from "motion/react";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import {
  type BuildLevel,
  ECONOMY,
  getBoard,
  getTileBaseRent,
  getTileBuildCost,
  getTileLandPrice,
  ruleEconomy,
  startLandingSalary,
} from "../../shared/board/index.js";
import {
  boardRule,
  buyoutPrice,
  economyRule,
  getProperty,
  type PublicState,
  powerCutActive,
  previewPropertyRent,
  propertyRent,
  propertyRentAt,
  rentBoost,
  resortCount,
  resortFestivals,
  type Seat,
  worldTourRule,
} from "../../shared/engine/index.js";
import { useDirector } from "../director/director.js";
import { translate as t, useLocale } from "../i18n.js";
import {
  levelName,
  money,
  PLAYER_COLORS,
  tileName,
  tilePrice,
} from "./board-display.js";
import { rentEffects } from "./decision-copy.js";
import Icon from "./Icon.js";
import {
  type Figure,
  Figures,
  PlacePicture,
  RentEffects,
  typeset,
} from "./PlaceSheet.js";
import type { SheetSide } from "./sheet-dock.js";
import "./CityCard.css";

const LEVELS: readonly BuildLevel[] = [0, 1, 2, 3, 4, 5];
const RESORT_COUNTS = [1, 2, 3, 4] as const;

// Inspecting a space answers what it costs to land there: who owns it, the rent
// due now, what multiplies it, and every price and rent by building level.
export default function CityCard({
  state,
  seat,
  index,
  side,
  onClose,
}: {
  state: PublicState;
  /** Null for someone watching the match without a seat. */
  seat: Seat | null;
  /** The space on show. */
  index: number;
  side: SheetSide;
  onClose: () => void;
}) {
  // Subscribing here re-renders the whole card when the language changes.
  useLocale();
  const { reducedMotion } = useDirector();
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previousFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    dialog.showModal();
    dialog.querySelector("h2")?.focus();
    return () => {
      dialog.close();
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);

  const tile = getBoard(state.config)[index];
  const property = getProperty(state, index);
  const owner =
    property?.owner != null
      ? state.players.find((player) => player.seat === property.owner)
      : null;
  const ownerColor = owner ? PLAYER_COLORS[owner.seat] : undefined;
  const kind =
    tile.kind === "city"
      ? t("Ville", "City")
      : tile.kind === "resort"
        ? t("Plage", "Beach")
        : t("Case spéciale", "Special space");

  return createPortal(
    <motion.dialog
      ref={dialogRef}
      className="place-sheet surface city-card-dialog"
      data-side={side}
      aria-labelledby="city-card-title"
      initial={
        reducedMotion ? false : { opacity: 0, x: side === "right" ? 12 : -12 }
      }
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: reducedMotion ? 0 : 0.24, ease: "easeOut" }}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        // A click on the backdrop lands on the dialog itself.
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="city-card" data-space={index} data-kind={tile.kind}>
        <div className="place-image">
          <PlacePicture
            state={state}
            tile={index}
            color={ownerColor}
            className="city-art"
          />
        </div>
        <header className="place-title">
          <h2 id="city-card-title" tabIndex={-1}>
            {tileName(index, state.config)}
          </h2>
          <p className="place-context">
            <span>
              {kind} ·{" "}
              {t(`case ${index + 1} sur 32`, `space ${index + 1} of 32`)}
            </span>
            {property && !owner && (
              <span className="place-owner">
                {t("Sans propriétaire", "No owner yet")}
              </span>
            )}
            {property && owner && (
              <span className="place-owner">
                <span
                  className="player-dot"
                  style={{ color: ownerColor }}
                  aria-hidden="true"
                />
                <span className="place-owner-name">
                  {owner.seat === seat ? t("Vous", "You") : owner.name}
                </span>
                <span className="place-owner-level">
                  {tile.kind === "resort"
                    ? resortTotal(resortCount(state, owner.seat))
                    : levelName(property.level)}
                </span>
              </span>
            )}
          </p>
        </header>
        <div className="place-controls">
          <button
            type="button"
            className="icon-button city-card-close"
            aria-label={t("Fermer l’inspection", "Close inspection")}
            onClick={onClose}
          >
            <Icon name="close" size={20} />
          </button>
        </div>
        <div className="place-body">
          {tile.kind === "city" ? (
            <CityDeed state={state} seat={seat} index={index} />
          ) : tile.kind === "resort" ? (
            <ResortDeed state={state} seat={seat} index={index} />
          ) : (
            <SpaceRule state={state} index={index} />
          )}
        </div>
      </section>
    </motion.dialog>,
    document.body,
  );
}

function resortTotal(count: number) {
  return count === 1
    ? t("1 plage", "1 beach")
    : t(`${count} plages`, `${count} beaches`);
}

/** What changes the rent of an owned property right now. */
function RentNow({ state, index }: { state: PublicState; index: number }) {
  const property = getProperty(state, index);
  if (!property) return null;
  const dark = powerCutActive(state, property);
  return (
    <>
      <RentEffects {...rentEffects(state, index)} className="city-card-boost" />
      {(dark || property.shielded) && (
        <ul className="place-effects">
          {dark && (
            <li data-source="power-cut">
              <Icon name="bolt" size={17} />
              {t("Courant coupé : aucun loyer", "Power cut: no rent for now")}
            </li>
          )}
          {property.shielded && (
            <li>
              <Icon name="shield" size={17} />
              {t("Protégée par un bouclier", "Guarded by a shield")}
            </li>
          )}
        </ul>
      )}
    </>
  );
}

function rentLabel(owner: Seat | null, seat: Seat | null) {
  return owner !== null && owner === seat
    ? t("Loyer que vous touchez", "Rent you collect")
    : t("Loyer à payer ici", "Rent due here");
}

function CityDeed({
  state,
  seat,
  index,
}: {
  state: PublicState;
  seat: Seat | null;
  index: number;
}) {
  const property = getProperty(state, index);
  const owner = property?.owner ?? null;
  const buyout = buyoutPrice(state, index);
  const rule = economyRule(state.config);
  const board = boardRule(state.config);
  const rules = ruleEconomy(rule);
  const levels = LEVELS.filter((level) => level <= rules.topLevel).map(
    (level) => ({
      level,
      cost: getTileBuildCost(index, level, rule, board),
      base: getTileBaseRent(index, level, rule, board),
      rent:
        owner === null
          ? previewPropertyRent(state, index, seat ?? state.activeSeat, level)
          : propertyRentAt(state, index, level),
    }),
  );
  // Without a bonus both rents are the same, and one column says it all.
  const boosted = levels.some(({ base, rent }) => rent !== base);
  const items: Figure[] =
    owner === null
      ? [
          {
            label: t("Prix d’achat du terrain", "Land price"),
            value: money(getTileLandPrice(index, rule, board)),
          },
          {
            label: t("Loyer juste après l’achat", "Rent right after buying"),
            value: money(
              previewPropertyRent(state, index, seat ?? state.activeSeat, 0),
            ),
          },
        ]
      : [
          {
            label: rentLabel(owner, seat),
            value: money(propertyRent(state, index)),
          },
          {
            label:
              owner === seat
                ? t("Rachat par un adversaire", "Buyout by a rival")
                : t("Prix de rachat", "Buyout price"),
            value:
              buyout === null ? t("Impossible", "Not allowed") : money(buyout),
          },
        ];
  return (
    <>
      <Figures items={items} />
      <RentNow state={state} index={index} />
      <table className="city-card-table">
        <caption>
          {t("Loyer selon les constructions", "Rent by building level")}
        </caption>
        <thead>
          <tr>
            <th scope="col">{t("Construction", "Building")}</th>
            <th scope="col">{t("Coût", "Cost")}</th>
            <th scope="col">
              {boosted ? t("Loyer de base", "Base rent") : t("Loyer", "Rent")}
            </th>
            {boosted && (
              <th scope="col">
                {owner === null
                  ? t("Après achat", "Once bought")
                  : t("Actuel", "Current")}
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {levels.map(({ level, cost, base, rent }) => {
            const current = owner !== null && property?.level === level;
            return (
              <tr key={level} aria-current={current ? "true" : undefined}>
                <th scope="row">{levelName(level)}</th>
                <td>{level === 0 ? money(cost) : `+${money(cost)}`}</td>
                <td>{money(base)}</td>
                {boosted && <td>{money(rent)}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="city-card-note">
        {rules.rentModifiers === "additive"
          ? t(
              `Rachat : deux fois l’investissement, sauf les hôtels protégés. Festival, monopole et championnat additionnent leurs bonus, jusqu’à ×${rules.maxRentMultiplier}.`,
              `Buyout: twice the investment, except protected Hotels. Festival, full-country and Championship bonuses add together, up to ×${rules.maxRentMultiplier}.`,
            )
          : t(
              "Rachat : deux fois l’investissement. Seul le plus grand bonus de festival, de monopole ou de championnat s’applique. Les monuments sont protégés et ne reçoivent aucun bonus.",
              "Buyout: twice the investment. Only the largest Festival, full-country or Championship bonus applies. Landmarks are protected and receive no bonus.",
            )}
      </p>
    </>
  );
}

function ResortDeed({
  state,
  seat,
  index,
}: {
  state: PublicState;
  seat: Seat | null;
  index: number;
}) {
  const owner = getProperty(state, index)?.owner ?? null;
  const rules = ruleEconomy(economyRule(state.config));
  const boost = rentBoost(state, index);
  // Rooms from rules version 8 pay a fourth resort more; older ones stop at three.
  const top = state.config.fourResortRent === true ? 4 : 3;
  const count =
    owner === null
      ? null
      : Math.min(top, Math.max(1, resortCount(state, owner)));
  const items: Figure[] =
    owner === null
      ? [
          {
            label: t("Prix d’achat", "Price"),
            value: money(tilePrice(index, state) ?? 0),
          },
          {
            label: t("Loyer juste après l’achat", "Rent right after buying"),
            value: money(
              previewPropertyRent(state, index, seat ?? state.activeSeat, 0),
            ),
          },
        ]
      : [
          {
            label: rentLabel(owner, seat),
            value: money(propertyRent(state, index)),
          },
          {
            label: t("Prix de rachat", "Buyout price"),
            value: t("Impossible", "Not allowed"),
          },
        ];
  return (
    <>
      <Figures items={items} />
      <RentNow state={state} index={index} />
      <table className="city-card-table">
        <caption>
          {t(
            "Loyer selon les plages du propriétaire",
            "Rent by beaches the owner holds",
          )}
        </caption>
        <thead>
          <tr>
            <th scope="col">{t("Plages possédées", "Beaches owned")}</th>
            <th scope="col">{t("Loyer de base", "Base rent")}</th>
            {boost && (
              <th scope="col">
                {t("Festival", "Festival")} ×{boost.multiplier}
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {RESORT_COUNTS.filter((resorts) => resorts <= top).map((resorts) => {
            const current = count === resorts;
            return (
              <tr key={resorts} aria-current={current ? "true" : undefined}>
                <th scope="row">
                  {resorts === 1
                    ? t("1 plage", "1 beach")
                    : resorts === 2
                      ? t("2 plages", "2 beaches")
                      : resorts === 3 && top === 3
                        ? t("3 plages ou plus", "3 beaches or more")
                        : resorts === 3
                          ? t("3 plages", "3 beaches")
                          : t("4 plages", "4 beaches")}
                </th>
                <td>{money(rules.resortRents[resorts])}</td>
                {boost && (
                  <td>
                    {money(rules.resortRents[resorts] * boost.multiplier)}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="city-card-note">
        {resortFestivals(state.config)
          ? t(
              "Les plages n’ont ni constructions ni rachat. Leur loyer dépend du nombre de plages du propriétaire ; un festival peut le multiplier.",
              "Beaches have no buildings or buyout. Rent depends on the owner’s beach count; a Festival can multiply it.",
            )
          : t(
              "Les plages n’ont ni constructions, ni festival, ni rachat. Leur loyer dépend du nombre de plages du propriétaire.",
              "Beaches have no buildings, Festival or buyout. Rent depends on the owner’s beach count.",
            )}
      </p>
    </>
  );
}

function SpaceRule({ state, index }: { state: PublicState; index: number }) {
  const host = state.championshipHost;
  const rules = ruleEconomy(economyRule(state.config));
  const { kind } = getBoard(state.config)[index];
  const figures = ((): Figure[] => {
    switch (kind) {
      case "start":
        return [
          {
            label: t("En passant", "Passing by"),
            value: `+${money(state.config.startSalary)}`,
          },
          ...(state.config.startLandingBonus === true
            ? [
                {
                  label: t("En s’y arrêtant", "Landing here"),
                  value: `+${money(startLandingSalary(state.config.startSalary))}`,
                },
              ]
            : []),
        ];
      case "island":
        return [
          {
            label: t("Traversée", "Fare"),
            value: money(rules.islandReleaseFee),
          },
          {
            label: t("Lancers au plus", "Rolls at most"),
            value: String(rules.islandMaxFailedEscapes),
          },
        ];
      case "championship":
        return [
          {
            label: t("Déplacement", "Moving it"),
            value:
              rules.championshipFee > 0
                ? money(rules.championshipFee)
                : t("Gratuit", "Free"),
          },
          {
            label: t("Loyer au plus", "Rent at most"),
            value: `×${rules.maxHostMultiplier}`,
          },
        ];
      case "world-tour":
        return [
          { label: t("Voyage", "Flight"), value: money(ECONOMY.worldTourFee) },
          {
            label: t("Lancer les dés", "Rolling"),
            value: t("Gratuit", "Free"),
          },
        ];
      case "tax":
        return [
          {
            label: t("Sur vos investissements", "On your investments"),
            value: t(`${ECONOMY.taxPercent} %`, `${ECONOMY.taxPercent}%`),
          },
          ...(rules.minimumTax > 0
            ? [
                {
                  label: t("Au moins", "At least"),
                  value: money(rules.minimumTax),
                },
              ]
            : []),
        ];
      default:
        return [];
    }
  })();
  const text = (() => {
    switch (kind) {
      case "start":
        return state.config.startLandingBonus === true
          ? t(
              `Recevez ${money(state.config.startSalary)} en passant par le départ, et ${money(startLandingSalary(state.config.startSalary))} en vous y arrêtant.`,
              `Receive ${money(state.config.startSalary)} when passing Start, and ${money(startLandingSalary(state.config.startSalary))} for landing on it.`,
            )
          : t(
              `Recevez ${money(state.config.startSalary)} en passant par le départ.`,
              `Receive ${money(state.config.startSalary)} when passing Start.`,
            );
      case "island":
        return state.config.escapeCard === true
          ? t(
              `Faites un double, utilisez votre carte d’évasion ou payez ${money(rules.islandReleaseFee)} pour repartir. Vous êtes libéré après ${rules.islandMaxFailedEscapes} lancers ratés.`,
              `Roll doubles, use your escape card or pay ${money(rules.islandReleaseFee)} to leave. You are released after ${rules.islandMaxFailedEscapes} failed rolls.`,
            )
          : t(
              `Un double ou le paiement de ${money(rules.islandReleaseFee)} vous permet de repartir. Vous êtes libéré après ${rules.islandMaxFailedEscapes} lancers ratés.`,
              `Roll doubles or pay ${money(rules.islandReleaseFee)} to leave. You are released after ${rules.islandMaxFailedEscapes} failed rolls.`,
            );
      case "championship":
        return rules.championshipFee > 0
          ? t(
              `Organisez le championnat dans une de vos villes : ${money(rules.championshipFee)} pour le déplacer, gratuit pour le renouveler. Chaque édition augmente son multiplicateur, jusqu’à ×${rules.maxHostMultiplier}.`,
              `Host the Championship in one of your cities: ${money(rules.championshipFee)} to move it, free to renew. Each edition increases its multiplier, up to ×${rules.maxHostMultiplier}.`,
            )
          : t(
              `Organisez gratuitement le championnat dans une de vos villes éligibles pour multiplier son loyer jusqu’à ×${rules.maxHostMultiplier}.`,
              `Host the Championship for free in an eligible city to multiply its rent up to ×${rules.maxHostMultiplier}.`,
            );
      case "world-tour":
        if (!rules.travelToFreeProperties)
          return t(
            `Au prochain tour, voyagez pour ${money(ECONOMY.worldTourFee)} vers une case libre, une de vos propriétés ou le départ, ou lancez les dés gratuitement.`,
            `On your next turn, travel for ${money(ECONOMY.worldTourFee)} to an unowned space, one of your properties or Start, or roll for free.`,
          );
        return worldTourRule(state.config) === "free-and-own"
          ? t(
              `Au prochain tour, voyagez pour ${money(ECONOMY.worldTourFee)} vers une propriété libre ou l’une des vôtres. Vous pouvez aussi lancer les dés gratuitement.`,
              `On your next turn, travel for ${money(ECONOMY.worldTourFee)} to an unowned property or one of your own. You may also roll for free.`,
            )
          : t(
              `Au prochain tour, voyagez pour ${money(ECONOMY.worldTourFee)} vers une propriété libre, ou vers vos propriétés si aucune n’est libre. Vous pouvez aussi lancer les dés gratuitement.`,
              `On your next turn, travel for ${money(ECONOMY.worldTourFee)} to an unowned property, or one of your properties when none is free. You may also roll for free.`,
            );
      case "chance":
        return t(
          "Piochez une carte. Fortune, voyage ou surprise au programme.",
          "Draw a card and follow its instructions.",
        );
      default:
        return t(
          `La taxe représente ${ECONOMY.taxPercent} % du montant investi dans vos propriétés${rules.minimumTax > 0 ? `, avec un minimum de ${money(rules.minimumTax)}` : ""}.`,
          `Tax is ${ECONOMY.taxPercent}% of the amount invested in your properties${rules.minimumTax > 0 ? `, with a ${money(rules.minimumTax)} minimum` : ""}.`,
        );
    }
  })();
  return (
    <>
      {figures.length > 0 && <Figures items={figures} />}
      <p className="tile-rule">{typeset(text)}</p>
      {kind === "championship" && host && (
        <p className="city-card-host">
          <Icon name="trophy" size={17} />
          {t(
            `En ce moment : ${tileName(host.tile, state.config)} · loyer ×${host.multiplier}`,
            `Now hosting: ${tileName(host.tile, state.config)} · rent ×${host.multiplier}`,
          )}
        </p>
      )}
    </>
  );
}
