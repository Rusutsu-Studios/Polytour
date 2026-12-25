import { afterEach, describe, expect, it, test, vi } from "vitest";
import { type Locale, setLocale } from "../i18n.js";
import { fullMoney, money, roundMoney, shortMoney } from "./board-display.js";

test.each([
  [0, "0"],
  [80_000, "80 k"],
  [645_400, "645 k"],
  [999_400, "999 k"],
  // Never "1000 k".
  [999_600, "1 M"],
  [7_430_000, "7,4 M"],
  [12_450_000, "12,5 M"],
  [-260_000, "-260 k"],
])("%i is read at a glance as %s", (value, text) => {
  expect(roundMoney(value).replace("\u00a0", " ").replace(".", ",")).toBe(text);
});

describe("the kept number formatters", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    setLocale("fr");
  });

  const AMOUNTS = [
    0, 7, 999, 1000, 1049, 1050, 64_500, 99_950, 645_400, 999_499, 999_500,
    999_999, 1_000_000, 1_234_567, 7_430_000, 12_450_000, 987_654_321,
  ].flatMap((amount) => [amount, -amount]);
  /** The same texts, each with a formatter of its own. */
  const fresh = (locale: string, options?: Intl.NumberFormatOptions) =>
    new Intl.NumberFormat(locale, options);
  function plain(value: number, locale: Locale) {
    const compact = locale === "fr" ? "fr-CH" : "en-GB";
    const size = Math.abs(value);
    const short = size >= 999_500 ? value / 1_000_000 : value / 1000;
    const written =
      size >= 1_000_000
        ? `${fresh(compact, { maximumFractionDigits: 2 }).format(value / 1_000_000)}\u00a0M`
        : size >= 1000
          ? `${fresh(compact, { maximumFractionDigits: 1 }).format(value / 1000)}\u00a0k`
          : fresh(compact).format(value);
    return {
      full: fresh(locale === "fr" ? "fr-FR" : "en-GB", {
        maximumFractionDigits: 0,
      }).format(value),
      money: written,
      short:
        size < 1000
          ? written
          : `${fresh(compact, { maximumSignificantDigits: 3 }).format(short)}\u00a0${size >= 999_500 ? "M" : "k"}`,
    };
  }
  const kept = (value: number) => ({
    full: fullMoney(value),
    money: money(value),
    short: shortMoney(value),
  });

  it("write what a new one would, in the language of the moment", () => {
    // Twice each: the second time, every formatter is one kept from before.
    for (const locale of ["fr", "en", "fr", "en"] as const) {
      setLocale(locale);
      for (const value of AMOUNTS)
        expect(kept(value), `${value} in ${locale}`).toEqual(
          plain(value, locale),
        );
    }
  });

  it("are made once", () => {
    for (const value of AMOUNTS) kept(value);
    const made = vi.spyOn(Intl, "NumberFormat");
    for (const value of AMOUNTS) kept(value);
    expect(made).not.toHaveBeenCalled();
  });
});
