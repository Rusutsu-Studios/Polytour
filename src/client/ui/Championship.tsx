import {
  getProperty,
  type PublicState,
  propertyRent,
} from "../../shared/engine/index.js";
import { en, useLocale } from "../i18n.js";
import { money, tileName } from "./board-display.js";
import { cardSubject } from "./CardArt.js";
import Icon from "./Icon.js";
import "./Championship.css";

/** The corner space of the board where players organise the championship. */
const STADIUM_TILE = 16;

/** The painted stadium of the cards, standing out over the edge of the chip. */
const Stadium = () => (
  <img
    className="championship-stadium"
    src={cardSubject("Stadium Call")}
    alt=""
    draggable={false}
  />
);

/**
 * Always in the top bar: the city that hosts the championship and what it
 * does to the rent. It opens that city's card, or the rule while there is none.
 */
export default function ChampionshipChip({
  state,
  disabled,
  onInspect,
}: {
  state: PublicState;
  /** The board is asking for a choice, so no card may open over it. */
  disabled: boolean;
  onInspect: (tile: number) => void;
}) {
  const { t } = useLocale();
  const host = state.championshipHost;
  if (!host)
    return (
      <button
        type="button"
        className="championship-chip"
        data-empty
        disabled={disabled}
        title={t(
          "Aucune ville n’organise le championnat pour le moment",
          "No city hosts the championship yet",
        )}
        onClick={() => onInspect(STADIUM_TILE)}
      >
        <Icon name="trophy" size={20} />
        <span className="championship-city">
          {t("Pas de championnat", "No championship")}
        </span>
      </button>
    );
  const city = tileName(host.tile, state.config);
  const owner = getProperty(state, host.tile)?.owner ?? null;
  const ownerName = state.players.find((player) => player.seat === owner)?.name;
  const rent = money(propertyRent(state, host.tile));
  const label = ownerName
    ? t(
        `Championnat à ${city}, chez ${ownerName} : loyer ×${host.multiplier}, soit ${rent}`,
        en`Championship in ${city}, owned by ${ownerName}: rent ×${host.multiplier}, ${rent}`,
      )
    : t(
        `Championnat à ${city} : loyer ×${host.multiplier}`,
        en`Championship in ${city}: rent ×${host.multiplier}`,
      );
  return (
    <button
      type="button"
      className="championship-chip"
      disabled={disabled}
      title={label}
      aria-label={label}
      onClick={() => onInspect(host.tile)}
    >
      <Stadium />
      <span className="championship-city">{city}</span>
      <span className="championship-multiplier">
        <span className="championship-word">{t("loyer", "rent")} </span>
        {`×${host.multiplier}`}
      </span>
    </button>
  );
}
