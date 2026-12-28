import { useSyncExternalStore } from "react";
import { LOCALES, type Locale } from "./locales.js";
import { applyLocaleMetadata } from "./seo.js";
import {
  getSettings,
  subscribeSettings,
  updateSettings,
} from "./settings/store.js";

export type { Locale };

/** The sentences of one language, filed under the English ones. */
export type Catalogue = Readonly<Record<string, string>>;

/**
 * French and English are written where they are used. The other languages have a
 * file each, which only their players fetch.
 */
const CATALOGUES: Readonly<
  Record<Exclude<Locale, "fr" | "en">, () => Promise<{ default: Catalogue }>>
> = {
  de: () => import("./languages/de.js"),
  es: () => import("./languages/es.js"),
  it: () => import("./languages/it.js"),
};

/** The language on screen, and its sentences: they come before it changes. */
let shown: Locale = "en";
let catalogue: Catalogue = {};
/** The chosen language could not be fetched. */
let lost = false;
let arrival = Promise.resolve();
const listeners = new Set<() => void>();

function show(locale: Locale, sentences: Catalogue) {
  shown = locale;
  catalogue = sentences;
  lost = false;
  applyLocaleMetadata(locale, translate);
  for (const listener of listeners) listener();
}

function follow() {
  const next = getSettings().locale;
  if (next === shown) {
    if (lost) show(next, catalogue);
    return;
  }
  if (next === "fr" || next === "en") {
    show(next, {});
    return;
  }
  // A player can choose again before the first choice has come.
  const chosen = () => getSettings().locale === next;
  arrival = CATALOGUES[next]().then(
    ({ default: sentences }) => {
      if (chosen()) show(next, sentences);
    },
    () => {
      // The choice is kept: the next page tries again.
      if (!chosen()) return;
      lost = true;
      applyLocaleMetadata(shown, translate);
      for (const listener of listeners) listener();
    },
  );
}

if (shown === getSettings().locale) applyLocaleMetadata(shown, translate);
follow();
subscribeSettings(follow);

/** Settles once the chosen language is on screen, or could not be fetched. */
export const languageReady = (): Promise<void> => arrival;

export const getLocale = (): Locale => shown;

export function setLocale(next: Locale) {
  updateSettings({ locale: next });
}

/** How the language on screen writes amounts, dates and times. */
export const localeTag = () => LOCALES[shown].tag;

/** An English sentence with values in it: `{0} rolls again` and `["Ada"]`. */
export type Sentence = {
  readonly pattern: string;
  readonly values: readonly unknown[];
};

const patterns = new WeakMap<TemplateStringsArray, string>();

/**
 * Marks the English of `translate` when it holds values, so that the other
 * languages can put them where they want: en`${name} rolls again`. A value is a
 * name, a number or words already translated, never English.
 */
export function en(
  strings: TemplateStringsArray,
  ...values: readonly unknown[]
): Sentence {
  let pattern = patterns.get(strings);
  if (pattern === undefined) {
    pattern = strings.reduce((text, part, index) => {
      return `${text}{${index - 1}}${part}`;
    });
    patterns.set(strings, pattern);
  }
  return { pattern, values };
}

/** A French and an English name kept in a table: `translate(...name)`. */
export const words = (fr: string, english: string) => [fr, english] as const;

export function translate(fr: string, english: string | Sentence): string {
  if (shown === "fr") return fr;
  if (typeof english === "string") return catalogue[english] ?? english;
  const { pattern, values } = english;
  return (catalogue[pattern] ?? pattern).replace(/\{(\d+)\}/g, (_, index) =>
    String(values[Number(index)]),
  );
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Language is a local display preference; it never enters the room protocol. */
export function useLocale() {
  const current = useSyncExternalStore(
    subscribe,
    getLocale,
    () => "fr" as Locale,
  );
  return { locale: current, setLocale, t: translate };
}

/** Whether the chosen language is missing: another one stands in for it. */
export const useLanguageLost = () =>
  useSyncExternalStore(
    subscribe,
    () => lost,
    () => false,
  );

/** "de" before a French name, shortened before a vowel: d’Atlas, de Milo. */
export const ofName = (name: string) =>
  /^[aeiouyàâéèêëîïôöùûü]/i.test(name) ? `d’${name}` : `de ${name}`;
