import { useSyncExternalStore } from "react";
import { isPhone } from "./display.js";

/**
 * A phone in either direction, or a small tablet held upright. The stylesheets
 * `phone.css` and `MatchPhone.css` ask the same question in the same words.
 */
export const PHONE_SCREEN =
  "(orientation: portrait) and (max-width: 900px), (orientation: landscape) and (max-height: 500px)";

let screen: MediaQueryList | undefined;
const query = () => {
  screen ??= window.matchMedia(PHONE_SCREEN);
  return screen;
};

/** Follows a phone that turns, and a window that changes size. */
export function usePhoneScreen(): boolean {
  return useSyncExternalStore(
    (changed) => {
      query().addEventListener("change", changed);
      return () => query().removeEventListener("change", changed);
    },
    () => query().matches,
    () => false,
  );
}

/** What is said of "this PC", on the phone that is held instead. */
export const deviceWords = (text: string) =>
  isPhone()
    ? text
        .replace(/\b(ce) PC\b/i, "$1 téléphone")
        .replace(/\b(this) PC\b/i, "$1 phone")
    : text;

/** An instruction written for a mouse, in the words of a screen that is touched. */
export function touchWords(text: string): string {
  if (!window.matchMedia("(hover: none) and (pointer: coarse)").matches)
    return text;
  return text
    .replace(/Cliquez(?: sur)?/g, "Touchez")
    .replace(/cliquez(?: sur)?/g, "touchez")
    .replace(/Click/g, "Tap")
    .replace(/click/g, "tap");
}
