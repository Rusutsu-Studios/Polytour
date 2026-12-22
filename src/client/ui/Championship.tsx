import type { CSSProperties } from "react";
import {
  getProperty,
  type PublicState,
  propertyRent,
} from "../../shared/engine/index.js";
import { useLocale } from "../i18n.js";
import { money, PLAYER_COLORS, tileName } from "./board-display.js";
import Icon from "./Icon.js";
import "./Championship.css";

/** The corner space of the board where players organise the championship. */
const STADIUM_TILE = 16;

/**
 * Always beside the clock: the city that hosts the championship and what it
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
        <Icon name="trophy" size={17} />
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
        `Championship in ${city}, owned by ${ownerName}: rent ×${host.multiplier}, ${rent}`,
      )
    : t(
        `Championnat à ${city} : loyer ×${host.multiplier}`,
        `Championship in ${city}: rent ×${host.multiplier}`,
      );
  return (
    <button
      type="button"
      className="championship-chip"
      style={
        {
          "--player-color": owner === null ? "#b98a3e" : PLAYER_COLORS[owner],
        } as CSSProperties
      }
      disabled={disabled}
      title={label}
      aria-label={label}
      onClick={() => onInspect(host.tile)}
    >
      <Icon name="trophy" size={17} />
      <span className="championship-city">{city}</span>
      <span className="championship-multiplier">
        <span className="championship-word">{t("loyer", "rent")} </span>
        {`×${host.multiplier}`}
      </span>
    </button>
  );
}
