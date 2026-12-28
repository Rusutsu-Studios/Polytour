import { type CSSProperties, useId } from "react";
import { getBoard } from "../../../shared/board/index.js";
import {
  buyoutPrice,
  getProperty,
  type PlayerState,
  type PublicState,
  propertyInvestedValue,
  propertyRent,
  shieldActive,
} from "../../../shared/engine/index.js";
import { en, ofName, useLocale } from "../../i18n.js";
import { levelName, money, tileColor, tileName } from "../board-display.js";
import CardArt from "../CardArt.js";
import { cardName, describeChanceCard } from "../chance-display.js";
import { propertyCount } from "../counts.js";
import Icon from "../Icon.js";
import RentEffects from "../RentEffects.js";
import { rentEffects } from "../rent-effects.js";
import { PlaceArt } from "./ControllerDecision.js";
import { countryGroups } from "./tile-groups.js";

/** One property as its owner thinks of it: what it earns, and what it risks. */
export function CityLine({
  state,
  tile,
}: {
  state: PublicState;
  tile: number;
}) {
  const { t } = useLocale();
  const property = getProperty(state, tile);
  if (!property) return null;
  const city = getBoard(state.config)[tile].kind === "city";
  const price = buyoutPrice(state, tile);
  const effects = rentEffects(state, tile, property.owner);
  return (
    <li
      className="ctl-line"
      style={{ "--accent": tileColor(tile, state.config) } as CSSProperties}
    >
      <span className="ctl-line-art" aria-hidden="true">
        <PlaceArt state={state} tile={tile} />
      </span>
      <span className="ctl-line-text">
        <strong>
          {tileName(tile, state.config)}
          {shieldActive(state, property) && (
            <span
              className="ctl-shield"
              role="img"
              aria-label={t("Protégée par un bouclier", "Guarded by a shield")}
            >
              <Icon name="shield" size={18} />
            </span>
          )}
        </strong>
        <small>
          {city ? levelName(property.level) : t("Plage", "Beach")}
          {" · "}
          {price === null
            ? t("rachat impossible", "cannot be bought out")
            : t(`rachat ${money(price)}`, en`buyout ${money(price)}`)}
        </small>
        <RentEffects effects={effects} />
      </span>
      <span className="ctl-line-rent">
        <small>{t("Loyer", "Rent")}</small>
        <b>{money(propertyRent(state, tile))}</b>
      </span>
    </li>
  );
}

/** Everything a player owns: their cities by country, and the cards they keep. */
export default function ControllerCities({
  state,
  player,
  shared,
}: {
  state: PublicState;
  player: PlayerState;
  /** Several people play on this phone: their cities go under their names. */
  shared: boolean;
}) {
  const { t } = useLocale();
  const id = useId();
  const groups = countryGroups(state, player.seat);
  const worth = player.properties.reduce(
    (sum, tile) => sum + propertyInvestedValue(state, tile),
    0,
  );
  const count = player.properties.length;
  return (
    <section className="ctl-card" aria-labelledby={`${id}-cities`}>
      <header className="ctl-card-head">
        <h2 id={`${id}-cities`}>
          {shared ? player.name : t("Mes villes", "My cities")}
        </h2>
        {count > 0 && (
          <span>
            {t(
              `${propertyCount(count)} · ${money(worth)} investis`,
              en`${propertyCount(count)} · ${money(worth)} invested`,
            )}
          </span>
        )}
      </header>
      {count === 0 && (
        <p className="ctl-empty">
          {player.bankrupt
            ? t(
                "Vos villes sont de nouveau libres.",
                "Your cities are free again.",
              )
            : t(
                "Vous n’avez pas encore de ville. Arrêtez-vous sur une ville libre pour l’acheter.",
                "You have no city yet. Land on a free city to buy it.",
              )}
        </p>
      )}
      {groups.map(({ key, tiles, complete }) => (
        <section
          key={key}
          className="ctl-country"
          data-complete={complete || undefined}
        >
          {complete && (
            <h3 className="toy-tag">
              <Icon name="crown" size={17} />
              {key === "resort"
                ? t("Toutes les plages", "All the beaches")
                : t("Monopole", "Monopoly")}
            </h3>
          )}
          <ul className="ctl-lines">
            {tiles.map((tile) => (
              <CityLine key={tile} state={state} tile={tile} />
            ))}
          </ul>
        </section>
      ))}
      {player.heldCards.length > 0 && (
        <section className="ctl-kept" aria-labelledby={`${id}-cards`}>
          <h2 id={`${id}-cards`}>
            {shared
              ? t(`Cartes ${ofName(player.name)}`, en`${player.name}’s cards`)
              : t("Mes cartes", "My cards")}
          </h2>
          <ul className="ctl-lines">
            {player.heldCards.map((card) => (
              <li key={card} className="ctl-line">
                <span className="ctl-line-art" aria-hidden="true">
                  <CardArt card={card} />
                </span>
                <span className="ctl-line-text">
                  <strong>{cardName(card)}</strong>
                  <small>{describeChanceCard(card, state.config).text}</small>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  );
}
