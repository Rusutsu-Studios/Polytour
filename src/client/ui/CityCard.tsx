import { motion } from "motion/react";
import { type CSSProperties, useRef } from "react";
import { createPortal } from "react-dom";
import {
  type BuildLevel,
  CHANCE_AMOUNTS,
  getBoard,
  getTileBaseRent,
  getTileBuildCost,
  ruleEconomy,
} from "../../shared/board/index.js";
import {
  boardRule,
  buyoutPrice,
  cityTopLevel,
  economyRule,
  getPlayer,
  getProperty,
  lapShieldActive,
  type PublicState,
  powerCutActive,
  previewPropertyRent,
  propertyRent,
  propertyRentAt,
  rentBoost,
  resortCount,
  resortFestivals,
  type Seat,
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
import SpaceCard from "./SpaceCard.js";
import { useModal } from "./useLeaving.js";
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
  // The browser gives the focus back to what had it when the dialog closes.
  useModal(dialogRef);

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
  const headline = property ? rentHeadline(state, seat, index) : null;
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
        <div className="city-portrait" data-plain={property ? undefined : ""}>
          <div className="portrait-frame">
            <div className="portrait-window bay" data-side="top">
              {tile.kind === "city" || tile.kind === "resort" ? (
                <CityIllustration
                  tile={index}
                  boardRule={boardRule(state.config)}
                  level={property?.level ?? 0}
                  color={PLAYER_COLORS[owner?.seat ?? seat ?? state.activeSeat]}
                  free={!owner}
                />
              ) : (
                <SpaceArt kind={tile.kind} />
              )}
            </div>
            <div className="portrait-name tray-ribbon">
              <h2 id="city-card-title">{tileName(index, state.config)}</h2>
            </div>
            {property && headline && (
              <div className="portrait-body">
                <dl className="portrait-figure" data-tone={headline.tone}>
                  <dt>{headline.label}</dt>
                  <dd>{headline.figure}</dd>
                </dl>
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
            <ResortDeed state={state} seat={seat} index={index} />
          ) : (
            <SpaceCard state={state} seat={seat} index={index} />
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
function rentHeadline(
  state: PublicState,
  seat: Seat | null,
  index: number,
): { label: string; figure: string; tone?: "gain" | "loss" } {
  const owner = getProperty(state, index)?.owner ?? null;
  if (owner === null)
    return {
      label:
        getBoard(state.config)[index].kind === "city"
          ? t("Prix d’achat du terrain", "Land price")
          : t("Prix d’achat", "Price"),
      figure: money(tilePrice(index, state) ?? 0),
    };
  const figure = money(propertyRent(state, index));
  return owner === seat
    ? {
        label: t("Loyer que vous touchez", "Rent you collect"),
        figure,
        tone: "gain",
      }
    : { label: t("Loyer à payer ici", "Rent due here"), figure, tone: "loss" };
}

/** How long a Shield still protects this space, in its owner's laps. */
function ShieldLeft({ state, index }: { state: PublicState; index: number }) {
  const property = getProperty(state, index);
  if (!property || property.owner === null || !lapShieldActive(state, property))
    return null;
  const laps =
    (property.shieldUntilLap ?? 0) - getPlayer(state, property.owner).laps;
  return (
    <p className="city-card-buyout">
      {t("Bouclier : ni attaque ni rachat", "Shield: no attack or buyout")}
      <b>
        {t(
          `encore ${laps} tour${laps === 1 ? "" : "s"}`,
          `${laps} more lap${laps === 1 ? "" : "s"}`,
        )}
      </b>
    </p>
  );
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
  const rows = LEVELS.filter(
    (level) => level <= cityTopLevel(state.config),
  ).map((level) => ({
    level,
    cost: getTileBuildCost(index, level, rule, board),
    base: getTileBaseRent(index, level, rule, board),
    rent:
      owner === null
        ? previewPropertyRent(state, index, buyer, level)
        : propertyRentAt(state, index, level),
  }));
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
                    tile={index}
                    boardRule={board}
                    level={level}
                    color={PLAYER_COLORS[buyer]}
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
        <ShieldLeft state={state} index={index} />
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
          <strong>
            {t(
              `Un monopole (toutes les villes du pays au même propriétaire) donne un loyer ×${CHANCE_AMOUNTS.countryMultiplier}.`,
              `A monopoly (one owner for every city of the country) makes the rent ×${CHANCE_AMOUNTS.countryMultiplier}.`,
            )}
          </strong>{" "}
          {rules.rentModifiers === "additive"
            ? t(
                `Rachat : deux fois l’investissement${state.config.hotelsAllowed === false ? "" : ", sauf les hôtels protégés"}. Festival, monopole et championnat additionnent leurs bonus, jusqu’à ×${rules.maxRentMultiplier}.`,
                `Buyout: twice the investment${state.config.hotelsAllowed === false ? "" : ", except protected Hotels"}. Festival, monopoly and Championship bonuses add together, up to ×${rules.maxRentMultiplier}.`,
              )
            : t(
                "Rachat : deux fois l’investissement. Seul le plus grand bonus de festival, de monopole ou de championnat s’applique. Les monuments sont protégés et ne reçoivent aucun bonus.",
                "Buyout: twice the investment. Only the largest Festival, monopoly or Championship bonus applies. Landmarks are protected and receive no bonus.",
              )}
        </p>
      </div>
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
                        tile={index}
                        boardRule={boardRule(state.config)}
                        level={0}
                        color={PLAYER_COLORS[owner ?? seat ?? state.activeSeat]}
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
      <ShieldLeft state={state} index={index} />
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
