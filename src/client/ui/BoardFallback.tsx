import type { CSSProperties } from "react";
import { getBoard } from "../../shared/board/index.js";
import type { GameConfig, PublicState } from "../../shared/engine/index.js";
import {
  getProperty,
  propertyRefund,
  propertyRent,
} from "../../shared/engine/index.js";
import { translate as t } from "../i18n.js";
import ActionButton from "./ActionButton.js";
import {
  money,
  PLAYER_COLORS,
  tileColor,
  tileName,
  tilePrice,
} from "./board-display.js";
import PlayerAvatar from "./PlayerAvatar.js";
import "./BoardFallback.css";

/** Column and row of a space on the ring: Start at the lower right, then around. */
function ringPlace(tile: number) {
  const along = tile % 8;
  if (tile < 8) return { gridColumn: 9 - along, gridRow: 9 };
  if (tile < 16) return { gridColumn: 1, gridRow: 9 - along };
  if (tile < 24) return { gridColumn: 1 + along, gridRow: 1 };
  return { gridColumn: 9, gridRow: 1 + along };
}

/** The whole board as plain buttons, when WebGL is missing or fails. */
export default function BoardFallback({
  state,
  onSelect,
  saleTargets,
  saleSelected,
  saleBlocked = false,
  targets,
  picked,
  config,
}: {
  state: PublicState | null;
  onSelect: (tile: number) => void;
  saleTargets?: readonly number[];
  saleSelected?: number | null;
  saleBlocked?: boolean;
  targets?: readonly number[] | null;
  picked?: number | null;
  config?: GameConfig;
}) {
  const choices = targets ?? saleTargets;
  const chosen = targets != null ? picked : saleSelected;
  const boardConfig = state?.config ?? config;
  return (
    <section
      className="flat-board"
      data-sale-active={saleTargets !== undefined}
      data-pick-active={targets != null}
      aria-label={t("Plateau accessible", "Accessible board")}
    >
      <div className="flat-board-ring">
        <p className="flat-board-note">
          {t("Vue légère du plateau", "Simple board view")}
        </p>
        {getBoard(boardConfig).map((tile) => {
          const owner = state ? getProperty(state, tile.index)?.owner : null;
          const price = tilePrice(
            tile.index,
            state ?? (config ? { config } : null),
          );
          const forSale = saleTargets?.includes(tile.index) ?? false;
          const amount =
            state && forSale
              ? `+${money(propertyRefund(state, tile.index))}`
              : state && owner != null
                ? money(propertyRent(state, tile.index))
                : price != null && money(price);
          const visitors =
            state?.players.filter(
              (player) => !player.bankrupt && player.position === tile.index,
            ) ?? [];
          return (
            <ActionButton
              type="button"
              key={tile.index}
              style={
                {
                  ...ringPlace(tile.index),
                  "--tile-color": tileColor(tile.index, boardConfig),
                } as CSSProperties
              }
              data-sale={forSale || undefined}
              data-pick={targets?.includes(tile.index) || undefined}
              aria-pressed={
                choices?.includes(tile.index)
                  ? chosen === tile.index
                  : undefined
              }
              aria-label={
                state && forSale
                  ? t(
                      `Choisir ${tileName(tile.index, boardConfig)} à vendre · ${money(propertyRefund(state, tile.index))}`,
                      `Select ${tileName(tile.index, boardConfig)} to sell · ${money(propertyRefund(state, tile.index))}`,
                    )
                  : undefined
              }
              disabledReason={
                saleBlocked
                  ? t(
                      "Attendez la fin de l’action en cours.",
                      "Wait for the current action to finish.",
                    )
                  : t(
                      "Choisissez une propriété en surbrillance disponible pour cette action.",
                      "Choose a highlighted property available for this action.",
                    )
              }
              disabled={
                choices !== undefined &&
                (saleBlocked || !choices.includes(tile.index))
              }
              onClick={() => onSelect(tile.index)}
            >
              <span>{tileName(tile.index, boardConfig)}</span>
              {amount && (
                <b
                  // A sale is money in, whoever owns the place.
                  style={
                    owner != null && !forSale
                      ? { color: PLAYER_COLORS[owner] }
                      : undefined
                  }
                >
                  {amount}
                </b>
              )}
              {visitors.length > 0 && (
                <span className="flat-board-visitors">
                  {visitors.map((player) => (
                    <PlayerAvatar key={player.seat} seat={player.seat} />
                  ))}
                </span>
              )}
            </ActionButton>
          );
        })}
      </div>
    </section>
  );
}
