import { LOCALE_LIST, LOCALES, type Locale } from "./locales.js";

function setMeta(attribute: "name" | "property", key: string, value: string) {
  document
    .querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`)
    ?.setAttribute("content", value);
}

/** Language is a display preference on the same canonical URL. */
export function applyLocaleMetadata(
  locale: Locale,
  t: (fr: string, en: string) => string,
) {
  if (typeof document === "undefined") return;
  const title = t(
    "Polytour - Jeu de plateau multijoueur en ligne",
    "Polytour - Online Multiplayer Board Game",
  );
  const description = t(
    "Jouez à Polytour, un jeu de plateau immobilier pour 2 à 8 joueurs. Achetez des villes, construisez et jouez entre amis ou contre des bots dans votre navigateur.",
    "Play Polytour, a property-trading board game for 2-8 players. Buy cities, build and play with friends or bots in your browser.",
  );
  const imageAlt = t(
    "Plateau de jeu Polytour avec ses villes et ses pions",
    "Polytour game board with cities and player tokens",
  );
  document.documentElement.lang = locale;
  document.title = title;
  setMeta("name", "description", description);
  setMeta("property", "og:title", title);
  setMeta("property", "og:description", description);
  setMeta("property", "og:image:alt", imageAlt);
  setMeta("property", "og:locale", LOCALES[locale].social);
  for (const [index, other] of LOCALE_LIST.filter(
    (each) => each !== locale,
  ).entries())
    document
      .querySelectorAll('meta[property="og:locale:alternate"]')
      [index]?.setAttribute("content", LOCALES[other].social);
  setMeta("name", "twitter:title", title);
  setMeta("name", "twitter:description", description);
  setMeta("name", "twitter:image:alt", imageAlt);
}
