import { motion } from "motion/react";
import { type CSSProperties, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import {
  type BuildLevel,
  ECONOMY,
  getBoard,
  getTileBaseRent,
  getTileBuildCost,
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
  tileColor,
  tileName,
  tilePrice,
} from "./board-display.js";
import CityIllustration from "./CityIllustration.js";
import Icon from "./Icon.js";
import PlayerAvatar from "./PlayerAvatar.js";
import RentEffects from "./RentEffects.js";
import { rentEffects } from "./rent-effects.js";
import SpaceArt, { spaceAccent } from "./SpaceArt.js";
import "./Tray.css";
import "./CityCard.css";

const LEVELS: readonly BuildLevel[] = [0, 1, 2, 3, 4, 5];
const RESORT_COUNTS = [1, 2, 3, 4] as const;

// Inspecting a space answers what it costs to land there. The space itself is a
// card to hold, with its owner and the figure that matters now; the sheet beside
// it lists every rent, or says the rule of a special space.
export default function CityCard({
  state,
  seat,
  selected,
  onClose,
}: {
  state: PublicState;
  /** Null for someone watching the match without a seat. */
  seat: Seat | null;
  selected: number | null;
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
    return () => {
      dialog.close();
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);

  const index =
    selected ??
    state.players.find((player) => player.seat === state.activeSeat)
      ?.position ??
    0;
  const tile = getBoard(state.config)[index];
  const property = getProperty(state, index);
  const owner =
    property?.owner != null
      ? state.players.find((player) => player.seat === property.owner)
      : null;
  const accent =
    tile.kind === "city" || tile.kind === "resort"
      ? tileColor(index, state.config)
      : spaceAccent(tile.kind);
  const [label, figure, tone] = headline(state, seat, index);
  return createPortal(
    // biome-ignore lint/a11y/useKeyWithClickEvents: the backdrop click is a mouse shortcut; Escape and the close button cover the keyboard.
    <dialog
      ref={dialogRef}
      className="city-card-dialog"
      aria-labelledby="city-card-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        // A click on the backdrop lands on the dialog itself.
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <motion.section
        className="city-card"
        data-space={index}
        data-kind={tile.kind}
        style={{ "--accent": accent } as CSSProperties}
        initial={reducedMotion ? false : { opacity: 0, y: 40 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{
          duration: reducedMotion ? 0 : 0.3,
          ease: [0.2, 0.9, 0.3, 1.1],
        }}
      >
        <div className="city-portrait">
          <div className="portrait-window">
            {tile.kind === "city" || tile.kind === "resort" ? (
              <CityIllustration
                level={property?.level ?? 0}
                color={PLAYER_COLORS[owner?.seat ?? seat ?? state.activeSeat]}
                accent={tileColor(index, state.config)}
                resort={tile.kind === "resort"}
                flag={Boolean(owner)}
              />
            ) : (
              <SpaceArt kind={tile.kind} />
            )}
          </div>
          <div className="portrait-name tray-ribbon">
            <h2 id="city-card-title">{tileName(index, state.config)}</h2>
          </div>
          <div className="portrait-body">
            <dl className="portrait-figure" data-tone={tone}>
              <dt>{label}</dt>
              <dd>{figure}</dd>
            </dl>
            {property && (
              <div className="portrait-owner">
                {owner ? (
                  <>
                    <PlayerAvatar seat={owner.seat} />
                    <span>
                      <strong>
                        {owner.seat === seat
                          ? t(`${owner.name} (vous)`, `${owner.name} (you)`)
                          : owner.name}
                      </strong>
                      {tile.kind === "resort"
                        ? resortTotal(resortCount(state, owner.seat))
                        : levelName(property.level)}
                    </span>
                  </>
                ) : (
                  <span>
                    <strong>{t("Sans propriétaire", "No owner yet")}</strong>
                    {t("Disponible à l’achat", "Available to buy")}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
        <div className="tray-piece city-sheet">
          <button
            type="button"
            className="icon-button city-card-close"
            aria-label={t("Fermer l’inspection", "Close inspection")}
            onClick={onClose}
          >
            <Icon name="close" size={20} />
          </button>
          {tile.kind === "city" ? (
            <CityDeed state={state} seat={seat} index={index} />
          ) : tile.kind === "resort" ? (
            <ResortDeed state={state} index={index} />
          ) : (
            <SpaceRule state={state} index={index} />
          )}
        </div>
      </motion.section>
    </dialog>,
    document.body,
  );
}

function resortTotal(count: number) {
  return count === 1
    ? t("1 plage en tout", "1 beach in all")
    : t(`${count} plages en tout`, `${count} beaches in all`);
}

/** The one figure to read first: what landing here costs, or what it brings. */
function headline(
  state: PublicState,
  seat: Seat | null,
  index: number,
): [label: string, figure: string, tone?: "gain" | "loss"] {
  const rules = ruleEconomy(economyRule(state.config));
  const owner = getProperty(state, index)?.owner ?? null;
  const kind = getBoard(state.config)[index].kind;
  switch (kind) {
    case "city":
    case "resort":
      if (owner === null)
        return [
          kind === "city"
            ? t("Prix d’achat du terrain", "Land price")
            : t("Prix d’achat", "Price"),
          money(tilePrice(index, state) ?? 0),
        ];
      return owner === seat
        ? [
            t("Loyer que vous touchez", "Rent you collect"),
            money(propertyRent(state, index)),
            "gain",
          ]
        : [
            t("Loyer à payer ici", "Rent due here"),
            money(propertyRent(state, index)),
            "loss",
          ];
    case "start":
      return [
        t("À chaque passage", "Each time you pass"),
        `+${money(state.config.startSalary)}`,
        "gain",
      ];
    case "island":
      return [t("Pour repartir", "To leave"), money(rules.islandReleaseFee)];
    case "championship":
      return state.championshipHost
        ? [
            t(
              `En ce moment à ${tileName(state.championshipHost.tile, state.config)}`,
              `Now in ${tileName(state.championshipHost.tile, state.config)}`,
            ),
            t(
              `Loyer ×${state.championshipHost.multiplier}`,
              `Rent ×${state.championshipHost.multiplier}`,
            ),
          ]
        : [
            t("Pour l’organiser", "To host it"),
            rules.championshipFee > 0
              ? money(rules.championshipFee)
              : t("Gratuit", "Free"),
          ];
    case "world-tour":
      return [t("Le voyage", "The trip"), money(ECONOMY.worldTourFee)];
    case "chance":
      return [t("À piocher", "To draw"), t("1 carte", "1 card")];
    case "tax":
      return [
        t("De vos propriétés", "Of your properties"),
        `${ECONOMY.taxPercent} %`,
        "loss",
      ];
  }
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
  const buyer = owner ?? seat ?? state.activeSeat;
  const buyout = buyoutPrice(state, index);
  const rule = economyRule(state.config);
  const board = boardRule(state.config);
  const rules = ruleEconomy(rule);
  const rows = LEVELS.filter((level) => level <= rules.topLevel).map(
    (level) => ({
      level,
      cost: getTileBuildCost(index, level, rule, board),
      base: getTileBaseRent(index, level, rule, board),
      rent:
        owner === null
          ? previewPropertyRent(state, index, buyer, level)
          : propertyRentAt(state, index, level),
    }),
  );
  // Without a bonus both rents are the same: one column says it.
  const boosted = rows.some((row) => row.rent !== row.base);
  const cut = property !== undefined && powerCutActive(state, property);
  return (
    <>
      <RentEffects effects={rentEffects(state, index, buyer)} />
      <table className="city-card-table" data-boosted={boosted}>
        <caption>
          {t("Loyer selon les constructions", "Rent by building level")}
        </caption>
        <thead>
          <tr>
            <th scope="col">{t("Construction", "Building")}</th>
            <th scope="col">{t("Coût", "Cost")}</th>
            {boosted && (
              <th scope="col" className="city-card-base">
                {t("Loyer de base", "Base rent")}
              </th>
            )}
            <th scope="col">
              {boosted
                ? owner === null
                  ? t("Après achat", "After buying")
                  : cut
                    ? t("Loyer actuel", "Current rent")
                    : t("Avec bonus", "With bonus")
                : t("Loyer", "Rent")}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ level, cost, base, rent }) => {
            const current = owner !== null && property?.level === level;
            return (
              <tr
                key={level}
                data-current={current}
                aria-current={current ? "true" : undefined}
              >
                <th scope="row">
                  <CityIllustration
                    level={level}
                    color={PLAYER_COLORS[buyer]}
                    accent={tileColor(index, state.config)}
                  />
                  {levelName(level)}
                </th>
                <td>{level === 0 ? money(cost) : `+${money(cost)}`}</td>
                {boosted && (
                  <td className="city-card-base" data-muted={rent !== base}>
                    {money(base)}
                  </td>
                )}
                <td className="city-card-rent">{money(rent)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="city-card-foot">
        {owner !== null && (
          <p className="city-card-buyout">
            {owner === seat
              ? t("Rachat par un adversaire", "Buyout by a rival")
              : t("Prix de rachat", "Buyout price")}
            <b>
              {buyout === null ? t("Impossible", "Not allowed") : money(buyout)}
            </b>
          </p>
        )}
        <p className="city-card-note">
          {rules.rentModifiers === "additive"
            ? t(
                `Rachat : deux fois l’investissement, sauf les hôtels protégés. Festival, monopole et championnat additionnent leurs bonus, jusqu’à ×${rules.maxRentMultiplier}.`,
                `Buyout: twice the investment, except protected Hotels. Festival, complete-country and Championship bonuses add together, up to ×${rules.maxRentMultiplier}.`,
              )
            : t(
                "Rachat : deux fois l’investissement. Seul le plus grand bonus de festival, de monopole ou de championnat s’applique. Les monuments sont protégés et ne reçoivent aucun bonus.",
                "Buyout: twice the investment. Only the largest Festival, complete-country or Championship bonus applies. Landmarks are protected and receive no bonus.",
              )}
        </p>
      </div>
    </>
  );
}

function ResortDeed({ state, index }: { state: PublicState; index: number }) {
  const owner = getProperty(state, index)?.owner ?? null;
  const rules = ruleEconomy(economyRule(state.config));
  const boost = rentBoost(state, index);
  // Rooms from rules version 8 pay a fourth resort more; older ones stop at three.
  const top = state.config.fourResortRent === true ? 4 : 3;
  const count =
    owner === null
      ? null
      : Math.min(top, Math.max(1, resortCount(state, owner)));
  return (
    <>
      <RentEffects effects={rentEffects(state, index, owner)} />
      <table className="city-card-table" data-boosted={boost !== null}>
        <caption>
          {t(
            "Loyer selon les plages du propriétaire",
            "Rent by beaches the owner holds",
          )}
        </caption>
        <thead>
          <tr>
            <th scope="col">{t("Plages possédées", "Beaches owned")}</th>
            <th scope="col">
              {boost ? t("Loyer de base", "Base rent") : t("Loyer", "Rent")}
            </th>
            {boost && <th scope="col">{t("Avec bonus", "With bonus")}</th>}
          </tr>
        </thead>
        <tbody>
          {RESORT_COUNTS.filter((resorts) => resorts <= top).map((resorts) => {
            const current = count === resorts;
            const rent = rules.resortRents[resorts];
            return (
              <tr
                key={resorts}
                data-current={current}
                aria-current={current ? "true" : undefined}
              >
                <th scope="row">
                  <span className="city-card-beaches">
                    {RESORT_COUNTS.slice(0, resorts).map((each) => (
                      <CityIllustration
                        key={each}
                        level={0}
                        color={PLAYER_COLORS[owner ?? 0]}
                        accent={tileColor(index, state.config)}
                        resort
                      />
                    ))}
                  </span>
                  {resorts === 1
                    ? t("1 plage", "1 beach")
                    : resorts === 3 && top === 3
                      ? t("3 plages ou plus", "3 beaches or more")
                      : t(`${resorts} plages`, `${resorts} beaches`)}
                </th>
                <td
                  data-muted={boost !== null}
                  className={boost ? undefined : "city-card-rent"}
                >
                  {money(rent)}
                </td>
                {boost && (
                  <td className="city-card-rent">
                    {money(rent * boost.multiplier)}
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
  const rules = ruleEconomy(economyRule(state.config));
  const text = (() => {
    switch (getBoard(state.config)[index].kind) {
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
  return <p className="tile-rule">{text}</p>;
}
