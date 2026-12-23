import { type ReactNode, useMemo } from "react";
import { getBoard } from "../../shared/board/index.js";
import type { BuildLevel } from "../../shared/board/types.js";
import { getProperty, type PublicState } from "../../shared/engine/index.js";
import { translate as t } from "../i18n.js";
import { tileColor } from "./board-display.js";
import type { rentEffects } from "./decision-copy.js";
import Icon from "./Icon.js";
import PlaceScene, { type Place } from "./PlaceScene.js";
import { type SheetSide, sheetSide } from "./sheet-dock.js";
import "./PlaceSheet.css";

// The parts every sheet about a space is made of: its picture, its figures,
// what multiplies its rent, and the seconds left to decide.

/** Keeps an amount with its unit, and French punctuation with its word. */
export const typeset = (text: string) =>
  text.replace(/ (?=[:;?!%]|[kM]\b)/g, "\u00a0");

/** The side opposite `tile`, as the board is turned when the sheet opens. */
export function useSheetSide(tile: number, opening = ""): SheetSide {
  // biome-ignore lint/correctness/useExhaustiveDependencies: `opening` names the sheet; a new one reads the board again.
  return useMemo(() => {
    const board = document.querySelector<HTMLElement>(".canvas-layer");
    return sheetSide(tile, Number(board?.dataset.boardYaw ?? 0));
  }, [tile, opening]);
}

/** The picture of a space, at a building level the board may not have yet. */
export function PlacePicture({
  state,
  tile,
  level,
  color,
  close,
  className,
  children,
}: {
  state: PublicState;
  tile: number;
  level?: BuildLevel;
  /** The owner's colour; without one the space is free. */
  color?: string;
  close?: boolean;
  className?: string;
  /** What stands in front of the place, in the units of its picture. */
  children?: ReactNode;
}) {
  const { kind } = getBoard(state.config)[tile];
  const place: Place =
    kind === "city"
      ? { kind, tile, level: level ?? getProperty(state, tile)?.level ?? 0 }
      : { kind };
  return (
    <PlaceScene
      place={place}
      region={tileColor(tile, state.config)}
      owner={color}
      flag={color !== undefined}
      close={close}
      className={className}
    >
      {children}
    </PlaceScene>
  );
}

export type Figure = {
  label: string;
  value: string;
  note?: string;
  tone?: "gain" | "loss";
  /** What is left once the choice is made. */
  balance?: boolean;
};

/** Key figures in aligned columns: two by two, or three on one line. */
export function Figures({
  items,
  className = "",
}: {
  items: readonly Figure[];
  className?: string;
}) {
  return (
    <dl className={`place-figures ${className}`} data-count={items.length}>
      {items.map((item) => (
        <div
          key={item.label}
          className={item.balance ? "ledger-balance" : undefined}
          data-tone={item.tone}
        >
          <dt>{item.label}</dt>
          <dd>{item.value}</dd>
          {item.note && <dd className="place-figure-note">{item.note}</dd>}
        </div>
      ))}
    </dl>
  );
}

/** Complete country, festival and championship, each with its multiplier. */
export function RentEffects({
  effects,
  total,
  className = "",
}: ReturnType<typeof rentEffects> & { className?: string }) {
  if (effects.length === 0) return null;
  return (
    <ul
      className={`place-effects ${className}`}
      aria-label={t("Bonus de loyer", "Rent bonuses")}
    >
      {effects.map((effect) => (
        <li key={effect.source} data-source={effect.source}>
          <Icon name={effect.icon} size={17} />
          {effect.label} <b>×{effect.multiplier}</b>
        </li>
      ))}
      {effects.length > 1 && (
        <li className="place-effects-total">
          {t("Loyer", "Rent")} <b>×{total}</b>
        </li>
      )}
    </ul>
  );
}

export function DecisionTimer({ seconds }: { seconds: number }) {
  return (
    <span
      className="decision-timer"
      role="timer"
      data-urgent={seconds <= 10}
      aria-label={t(
        `${seconds} secondes restantes`,
        `${seconds} seconds remaining`,
      )}
    >
      {seconds}s
    </span>
  );
}

/** The main button while the server answers, or while it cannot be reached. */
export function WaitingLabel({ offline }: { offline: boolean }) {
  return (
    <>
      <span className="spinner" aria-hidden="true" />
      {offline
        ? t("Reconnexion…", "Reconnecting…")
        : t("Veuillez patienter…", "Please wait…")}
    </>
  );
}

/** One answer among several: a radio row that reads as a line of a table. */
export function RowMark({ locked }: { locked: boolean }): ReactNode {
  return (
    <span className="place-row-mark" aria-hidden="true">
      {locked && <Icon name="lock" size={18} />}
    </span>
  );
}
