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
import Brand from "./Brand.js";
import {
  money,
  PLAYER_COLORS,
  tileColor,
  tileName,
  tilePrice,
} from "./board-display.js";
import DiceFaces from "./DiceFaces.js";
import PlayerAvatar from "./PlayerAvatar.js";
import SpaceArt from "./SpaceArt.js";
import type { Spotlight } from "./useSpotlight.js";
import "./BoardFallback.css";

/** Where a space sits on the ring: Start at the bottom right, then clockwise. */
function ringCell(index: number) {
  const step = index % 8;
  const [column, row] = [
    [9 - step, 9],
    [1, 9 - step],
    [1 + step, 1],
    [9, 1 + step],
  ][Math.floor(index / 8)];
  return { "--column": column, "--row": row };
}
/** Between two corners of the left or right edge, where the spaces are low. */
const onSide = (index: number) =>
  index % 8 > 0 && Math.floor(index / 8) % 2 === 1;

/** The board as a ring of buttons, for browsers without WebGL. */
export default function BoardFallback({
  state,
  onSelect,
  saleTargets,
  saleSelected,
  saleBlocked = false,
  targets,
  picked,
  won,
  spotlight,
  config,
}: {
  state: PublicState | null;
  onSelect: (tile: number) => void;
  saleTargets?: readonly number[];
  saleSelected?: readonly number[];
  saleBlocked?: boolean;
  targets?: readonly number[] | null;
  picked?: number | null;
  /** The spaces that won a finished match. */
  won?: readonly number[] | null;
  /** The spaces of the player whose panel is asked about. */
  spotlight?: Spotlight | null;
  config?: GameConfig;
}) {
  const choices = targets ?? saleTargets;
  const chosen = targets != null ? [picked] : saleSelected;
  const boardConfig = state?.config ?? config;
  // As on the 3D board, a roll is on the table until the turn passes.
  const roll =
    state?.lastRoll?.seat === state?.activeSeat ? state?.lastRoll : null;
  return (
    <section
      className="flat-board"
      data-sale-active={saleTargets !== undefined}
      data-pick-active={targets != null}
      data-spotlight={spotlight?.seat}
      aria-label={t("Plateau accessible", "Accessible board")}
    >
      <div className="flat-board-note">
        <span aria-hidden="true">
          <Brand />
        </span>
        {roll ? (
          <DiceFaces dice={roll.dice} seat={roll.seat} />
        ) : (
          <p>{t("Vue légère du plateau", "Simple board view")}</p>
        )}
      </div>
      {getBoard(boardConfig).map((tile) => {
        const owner = state ? getProperty(state, tile.index)?.owner : null;
        const price = tilePrice(
          tile.index,
          state ?? (config ? { config } : null),
        );
        return (
          <ActionButton
            type="button"
            key={tile.index}
            style={
              {
                ...ringCell(tile.index),
                "--tile-color": tileColor(tile.index, boardConfig),
                ...(owner != null && { "--owner": PLAYER_COLORS[owner] }),
              } as CSSProperties
            }
            data-side={onSide(tile.index) || undefined}
            data-sale={saleTargets?.includes(tile.index) || undefined}
            data-pick={targets?.includes(tile.index) || undefined}
            data-won={won?.includes(tile.index) || undefined}
            data-lit={spotlight?.tiles.includes(tile.index) || undefined}
            aria-pressed={
              choices?.includes(tile.index)
                ? Boolean(chosen?.includes(tile.index))
                : undefined
            }
            aria-label={
              state && saleTargets?.includes(tile.index)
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
            {tile.kind !== "city" && tile.kind !== "resort" && (
              <SpaceArt kind={tile.kind} />
            )}
            <span>{tileName(tile.index, boardConfig)}</span>
            {state && saleTargets?.includes(tile.index) ? (
              <b>+{money(propertyRefund(state, tile.index))}</b>
            ) : state && owner != null ? (
              <b>{money(propertyRent(state, tile.index))}</b>
            ) : (
              price != null && <b>{money(price)}</b>
            )}
            {state && (
              <span className="flat-board-pawns" aria-hidden="true">
                {state.players
                  .filter(
                    (player) =>
                      !player.bankrupt && player.position === tile.index,
                  )
                  .map((player) => (
                    <PlayerAvatar key={player.seat} seat={player.seat} />
                  ))}
              </span>
            )}
          </ActionButton>
        );
      })}
    </section>
  );
}
