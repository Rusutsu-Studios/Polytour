import { useSyncExternalStore } from "react";
import {
  type BoardCenter,
  DEFAULT_BOARD_CENTER,
  isBoardCenter,
} from "../board-center.js";
import { BOARD_ZOOM, clampBoardZoom } from "../board-view.js";

export type ClientSettings = {
  version: 1;
  graphics: "high" | "low" | "potato";
  boardCenter: BoardCenter;
  /** Without a choice of their own, a player follows the game's default. */
  boardCenterChosen: boolean;
  boardZoom: number;
  /** Keeps the board still: no orbit, pan or zoom while it is on. */
  boardViewLocked: boolean;
  reducedMotion: "system" | "on" | "off";
  locale: "fr" | "en";
  muted: boolean;
  /** Slider positions from 0 to 1. */
  musicVolume: number;
  soundVolume: number;
};

export const SETTINGS_KEY = "polytour.settings.v1";
const listeners = new Set<() => void>();
const motionListeners = new Set<() => void>();

function browserLocale(): ClientSettings["locale"] {
  if (typeof window === "undefined" || typeof navigator === "undefined")
    return "fr";
  for (const language of [...(navigator.languages ?? []), navigator.language]) {
    const supported = language?.toLowerCase().split("-")[0];
    if (supported === "fr" || supported === "en") return supported;
  }
  return "fr";
}

function defaults(): ClientSettings {
  return {
    version: 1,
    graphics: "high",
    boardCenter: DEFAULT_BOARD_CENTER,
    boardCenterChosen: false,
    boardZoom: BOARD_ZOOM.default,
    boardViewLocked: false,
    reducedMotion: "system",
    locale: browserLocale(),
    muted: false,
    musicVolume: 0.5,
    soundVolume: 0.7,
  };
}

function volume(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(1, Math.max(0, value))
    : fallback;
}

/**
 * The center this player picked, or null. The first saves with a center wrote the
 * town, the default of the time, along with any other setting: without the mark of
 * a choice it proves nothing, while any other center was picked.
 */
function chosenCenter(record: Record<string, unknown>): BoardCenter | null {
  const { boardCenter, boardCenterChosen = boardCenter !== "town" } = record;
  return boardCenterChosen === true && isBoardCenter(boardCenter)
    ? boardCenter
    : null;
}

function validate(value: unknown, fallback: ClientSettings): ClientSettings {
  if (!value || typeof value !== "object" || !("version" in value))
    return fallback;
  if (value.version !== 1) return fallback;
  const record = value as Record<string, unknown>;
  const center = chosenCenter(record);
  return {
    version: 1,
    graphics:
      record.graphics === "high" ||
      record.graphics === "low" ||
      record.graphics === "potato"
        ? record.graphics
        : fallback.graphics,
    boardCenter: center ?? fallback.boardCenter,
    boardCenterChosen: center !== null || fallback.boardCenterChosen,
    boardZoom:
      typeof record.boardZoom === "number" && Number.isFinite(record.boardZoom)
        ? clampBoardZoom(record.boardZoom)
        : fallback.boardZoom,
    boardViewLocked:
      typeof record.boardViewLocked === "boolean"
        ? record.boardViewLocked
        : fallback.boardViewLocked,
    reducedMotion:
      record.reducedMotion === "system" ||
      record.reducedMotion === "on" ||
      record.reducedMotion === "off"
        ? record.reducedMotion
        : fallback.reducedMotion,
    locale:
      record.locale === "fr" || record.locale === "en"
        ? record.locale
        : fallback.locale,
    muted: typeof record.muted === "boolean" ? record.muted : fallback.muted,
    musicVolume: volume(record.musicVolume, fallback.musicVolume),
    soundVolume: volume(record.soundVolume, fallback.soundVolume),
  };
}

function save(settings: ClientSettings) {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Preferences still apply to this page when browser storage is unavailable.
  }
}

function read(): ClientSettings {
  const fallback = defaults();
  if (typeof window === "undefined") return fallback;
  try {
    const saved = window.localStorage.getItem(SETTINGS_KEY);
    if (saved !== null) return validate(JSON.parse(saved) as unknown, fallback);
    const graphics = window.localStorage.getItem("polytour.lowGraphics");
    const motion = window.localStorage.getItem("polytour.reducedMotion");
    const locale = window.localStorage.getItem("polytour.locale");
    const migrated: ClientSettings = {
      ...fallback,
      graphics: graphics === "true" ? "low" : "high",
      reducedMotion:
        motion === "true" ? "on" : motion === "false" ? "off" : "system",
      locale: locale === "fr" || locale === "en" ? locale : fallback.locale,
    };
    save(migrated);
    return migrated;
  } catch {
    return fallback;
  }
}

let settings = read();
const systemMotion =
  typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)")
    : null;
let systemReducedMotion = systemMotion?.matches ?? false;

export function getSettings(): ClientSettings {
  return settings;
}

/**
 * An explicit answer always wins. Without one, the device decides, and Potato PC
 * also asks for less motion. Decor, camera, confetti and panels follow it.
 */
export function getReducedMotion(): boolean {
  return getStillPieces() || followsDevice();
}

/** What the device asks, for a player who did not answer. */
function followsDevice(): boolean {
  return settings.reducedMotion === "system" && systemReducedMotion;
}

/**
 * The dice, pawns and money tell the game: a device that asks for less motion
 * does not stop them. Desktops often ask it on their own, without a graphics
 * card or over a remote connection. Only the player's answer does, or Potato PC.
 */
export function getStillPieces(): boolean {
  return (
    settings.reducedMotion === "on" ||
    (settings.reducedMotion === "system" && settings.graphics === "potato")
  );
}

type Motion = { reduced: boolean; still: boolean };
const currentMotion = (): Motion => ({
  reduced: getReducedMotion(),
  still: getStillPieces(),
});

function notifyMotion(previous: Motion) {
  const { reduced, still } = currentMotion();
  if (typeof document !== "undefined")
    document.documentElement.dataset.reducedMotion = String(reduced);
  if (previous.reduced === reduced && previous.still === still) return;
  for (const listener of motionListeners) listener();
}

function apply(next: ClientSettings) {
  if (
    next.graphics === settings.graphics &&
    next.boardCenter === settings.boardCenter &&
    next.boardCenterChosen === settings.boardCenterChosen &&
    next.boardZoom === settings.boardZoom &&
    next.boardViewLocked === settings.boardViewLocked &&
    next.reducedMotion === settings.reducedMotion &&
    next.locale === settings.locale &&
    next.muted === settings.muted &&
    next.musicVolume === settings.musicVolume &&
    next.soundVolume === settings.soundVolume
  )
    return;
  const previousMotion = currentMotion();
  settings = next;
  notifyMotion(previousMotion);
  for (const listener of listeners) listener();
}

export function updateSettings(
  patch: Partial<Omit<ClientSettings, "version" | "boardCenterChosen">>,
) {
  const boardCenterChosen =
    settings.boardCenterChosen || patch.boardCenter !== undefined;
  const next = validate(
    { ...settings, ...patch, boardCenterChosen, version: 1 },
    settings,
  );
  save(next);
  apply(next);
}

export function subscribeSettings(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function subscribeReducedMotion(listener: () => void) {
  motionListeners.add(listener);
  return () => motionListeners.delete(listener);
}

export function useSettings() {
  return useSyncExternalStore(subscribeSettings, getSettings, getSettings);
}

export function useResolvedReducedMotion() {
  return useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotion,
    () => false,
  );
}

notifyMotion(currentMotion());
systemMotion?.addEventListener("change", (event) => {
  const previous = currentMotion();
  systemReducedMotion = event.matches;
  notifyMotion(previous);
});

if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key === SETTINGS_KEY || event.key === null) apply(read());
  });
}
