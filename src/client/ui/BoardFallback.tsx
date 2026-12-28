import type { CSSProperties, ReactNode } from "react";
import { getBoard } from "../../shared/board/index.js";
import type {
  GameConfig,
  PropertyState,
  PublicState,
  Seat,
} from "../../shared/engine/index.js";
import {
  getProperty,
  powerCutActive,
  propertyRefund,
  propertyRent,
  shieldActive,
} from "../../shared/engine/index.js";
import { en, translate as t } from "../i18n.js";
import ActionButton from "./ActionButton.js";
import Brand from "./Brand.js";
import {
  money,
  playerStyle,
  tileColor,
  tileName,
  tilePrice,
} from "./board-display.js";
import DiceFaces from "./DiceFaces.js";
import FlatLawn from "./FlatLawn.js";
import { flatCell, flatPawns } from "./flat-board.js";
import Icon, { type IconName } from "./Icon.js";
import PlayerAvatar from "./PlayerAvatar.js";
import SpaceArt from "./SpaceArt.js";
import type { Spotlight } from "./useSpotlight.js";
import "./BoardFallback.css";

/** One house per level, then a Hotel in their place. */
function Buildings({ level }: { level: PropertyState["level"] }) {
  if (level === 0) return null;
  return (
    <span className="flat-buildings" data-level={level}>
      {level === 4 ? (
        <svg viewBox="0 0 34 24" aria-hidden="true" focusable="false">
          <path className="wall" d="M3 8h28v15H3z" />
          <path className="roof" d="M1.5 2h31v6.5h-31z" />
          <path
            className="pane"
            d="M7 11.5h4v4H7zM15 11.5h4v4h-4zM23 11.5h4v4h-4zM14 18h6v5h-6z"
          />
        </svg>
      ) : (
        Array.from({ length: level }, (_, house) => (
          <svg
            // biome-ignore lint/suspicious/noArrayIndexKey: a house is its place.
            key={house}
            viewBox="0 0 20 20"
            aria-hidden="true"
            focusable="false"
          >
            <path className="wall" d="M4 9h12v10H4z" />
            <path className="roof" d="M10 1.5 18.5 10h-17z" />
            <path className="pane" d="M8 13h4v6H8z" />
          </svg>
        ))
      )}
    </span>
  );
}

/** What changes the rent of a space or protects it, pinned to the frame. */
function marks(state: PublicState, tile: number): IconName[] {
  const property = getProperty(state, tile);
  return [
    ...(state.championshipHost?.tile === tile ? (["trophy"] as const) : []),
    ...(state.festivalTiles.includes(tile) ? (["flag"] as const) : []),
    ...(property && shieldActive(state, property) ? (["shield"] as const) : []),
    ...(property && powerCutActive(state, property) ? (["bolt"] as const) : []),
  ];
}

/**
 * The board from above, drawn by the page itself: the choice of the slowest
 * computers, and what a browser without WebGL shows.
 */
export default function BoardFallback({
  state,
  waiting = [],
  onSelect,
  saleTargets,
  saleSelected,
  saleBlocked = false,
  targets,
  picked,
  won,
  spotlight,
  config,
  forRoom = false,
}: {
  state: PublicState | null;
  /** Who stands on Start before the match. */
  waiting?: readonly Seat[];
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
  /** A television shows the last roll to people who hold no dice. */
  forRoom?: boolean;
}) {
  const choices = targets ?? saleTargets;
  const chosen = targets != null ? [picked] : saleSelected;
  const boardConfig = state?.config ?? config;
  // As on the 3D board, a roll is on the table until the turn passes.
  const roll =
    forRoom || state?.lastRoll?.seat === state?.activeSeat
      ? state?.lastRoll
      : null;
  const pawns = flatPawns(
    state
      ? state.players.filter((player) => !player.bankrupt)
      : waiting.map((seat) => ({ seat, position: 0 })),
    state?.activeSeat,
  );
  return (
    <section
      className="flat-board"
      data-sale-active={saleTargets !== undefined}
      data-pick-active={targets != null}
      data-spotlight={spotlight?.seat}
      aria-label={t("Plateau en 2D", "2D board")}
    >
      <div className="flat-board-lawn">
        <FlatLawn />
        <span aria-hidden="true">
          <Brand />
        </span>
        {roll && <DiceFaces dice={roll.dice} seat={roll.seat} />}
      </div>
      {getBoard(boardConfig).map((tile) => {
        const property = state ? getProperty(state, tile.index) : undefined;
        const owner = property?.owner ?? null;
        const price = tilePrice(
          tile.index,
          state ?? (config ? { config } : null),
        );
        const land = tile.kind === "city" || tile.kind === "resort";
        const pins = state ? marks(state, tile.index) : [];
        const { side, column, row } = flatCell(tile.index);
        const name = tileName(tile.index, boardConfig);
        let amount: ReactNode = null;
        if (state && saleTargets?.includes(tile.index))
          amount = <b>+{money(propertyRefund(state, tile.index))}</b>;
        else if (state && owner !== null)
          amount = <b>{money(propertyRent(state, tile.index))}</b>;
        else if (price !== null) amount = <b>{money(price)}</b>;
        return (
          <ActionButton
            type="button"
            key={tile.index}
            style={
              {
                "--column": column,
                "--row": row,
                "--tile-color": tileColor(tile.index, boardConfig),
                ...(owner !== null && playerStyle(owner)),
              } as CSSProperties
            }
            data-side={side}
            data-kind={tile.kind}
            data-owner={owner ?? undefined}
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
                    `Choisir ${name} à vendre · ${money(propertyRefund(state, tile.index))}`,
                    en`Select ${name} to sell · ${money(propertyRefund(state, tile.index))}`,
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
            {land ? (
              <span className="flat-band" aria-hidden="true">
                {property && <Buildings level={property.level} />}
              </span>
            ) : (
              <SpaceArt kind={tile.kind} />
            )}
            <span className="flat-text">
              <span data-long={name.length > 9 || undefined}>{name}</span>
              {amount}
            </span>
            {pins.length > 0 && (
              <span className="flat-pins" aria-hidden="true">
                {pins.map((pin) => (
                  <i key={pin} data-pin={pin}>
                    <Icon name={pin} size={16} />
                  </i>
                ))}
              </span>
            )}
          </ActionButton>
        );
      })}
      <div className="flat-pawns" aria-hidden="true">
        {pawns.map(({ seat, tile, style }) => (
          <span
            key={seat}
            className="flat-pawn"
            data-seat={seat}
            data-tile={tile}
            data-turn={(state && seat === state.activeSeat) || undefined}
            // Two names for one hop: each new space starts it again.
            data-hop={tile % 2}
            style={style}
          >
            <PlayerAvatar seat={seat} />
          </span>
        ))}
      </div>
    </section>
  );
}
