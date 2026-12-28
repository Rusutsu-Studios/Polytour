import { en, translate as t } from "../i18n.js";

/** Counted things: one sentence each for one and for several, in any language. */
export const propertyCount = (count: number) =>
  count === 1
    ? t("1 propriété", "1 property")
    : t(`${count} propriété${count > 1 ? "s" : ""}`, en`${count} properties`);

export const cityCount = (count: number) =>
  count === 1
    ? t("1 ville", "1 city")
    : t(`${count} ville${count > 1 ? "s" : ""}`, en`${count} cities`);

export const cardCount = (count: number) =>
  count === 1
    ? t("1 carte", "1 card")
    : t(`${count} carte${count > 1 ? "s" : ""}`, en`${count} cards`);

export const spaceCount = (count: number) =>
  count === 1
    ? t("1 case", "1 space")
    : t(`${count} case${count > 1 ? "s" : ""}`, en`${count} spaces`);

export const lapCount = (count: number) =>
  count === 1 ? t("1 tour", "1 lap") : t(`${count} tours`, en`${count} laps`);

export const requestCount = (count: number) =>
  count === 1
    ? t("1 demande", "1 request")
    : t(`${count} demandes`, en`${count} requests`);
