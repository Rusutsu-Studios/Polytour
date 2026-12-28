/**
 * The languages of the interface, in the order a player reads them. `tag` writes
 * amounts and times, `social` tells link previews which language a title is in.
 */
export const LOCALES = {
  fr: { name: "Français", tag: "fr-CH", social: "fr_FR" },
  en: { name: "English", tag: "en-GB", social: "en_GB" },
  de: { name: "Deutsch", tag: "de-DE", social: "de_DE" },
  es: { name: "Español", tag: "es-ES", social: "es_ES" },
  it: { name: "Italiano", tag: "it-IT", social: "it_IT" },
} as const;

export type Locale = keyof typeof LOCALES;

export const isLocale = (value: unknown): value is Locale =>
  typeof value === "string" && Object.hasOwn(LOCALES, value);

export const LOCALE_LIST = Object.keys(LOCALES).filter(isLocale);
