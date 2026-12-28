import { afterEach, describe, expect, it, vi } from "vitest";

const load = (sentences: Record<string, string>) => () => ({
  default: sentences,
});

/** The language module as a page starts it, with a small Spanish and Italian. */
async function start(locale = "en") {
  vi.resetModules();
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("navigator", { languages: [locale], language: locale });
  vi.doMock(
    "./languages/es.js",
    load({ Play: "Jugar", "{0} pays {1}": "{1}: lo paga {0}" }),
  );
  vi.doMock("./languages/it.js", load({ Play: "Gioca" }));
  return import("./i18n.js");
}

afterEach(() => {
  vi.doUnmock("./languages/es.js");
  vi.doUnmock("./languages/it.js");
  vi.unstubAllGlobals();
});

describe("interface language", () => {
  it("shows French and English at once, with their values", async () => {
    const { en, getLocale, setLocale, translate } = await start();
    expect(translate("Jouer", "Play")).toBe("Play");
    expect(translate("Ada paie 5", en`${"Ada"} pays ${5}`)).toBe("Ada pays 5");
    setLocale("fr");
    expect(getLocale()).toBe("fr");
    expect(translate("Ada paie 5", en`${"Ada"} pays ${5}`)).toBe("Ada paie 5");
  });

  it("starts in the language of the browser once its sentences have come", async () => {
    const { en, getLocale, languageReady, translate } = await start("es-MX");
    await languageReady();
    expect(getLocale()).toBe("es");
    expect(translate("Jouer", "Play")).toBe("Jugar");
    // The language chooses the order of the values, and never reads them.
    expect(translate("", en`${"{1}"} pays ${"$&"}`)).toBe("$&: lo paga {1}");
  });

  it("falls back to English for a sentence the language lacks", async () => {
    const { en, languageReady, translate, words } = await start("es");
    await languageReady();
    expect(translate("Quitter", "Leave")).toBe("Leave");
    expect(translate("", en`${"Ada"} leaves`)).toBe("Ada leaves");
    expect(translate(...words("Jouer", "Play"))).toBe("Jugar");
  });

  it("keeps the last choice when languages arrive out of order", async () => {
    const { getLocale, languageReady, setLocale, translate } = await start();
    setLocale("es");
    const spanish = languageReady();
    setLocale("it");
    setLocale("fr");
    await spanish;
    await languageReady();
    expect(getLocale()).toBe("fr");
    setLocale("es");
    setLocale("it");
    await languageReady();
    expect(getLocale()).toBe("it");
    expect(translate("Jouer", "Play")).toBe("Gioca");
  });

  it("keeps the language on screen when another cannot be fetched", async () => {
    const { getLocale, languageReady, setLocale, translate } =
      await start("it");
    await languageReady();
    vi.doMock("./languages/es.js", () => {
      throw new Error("offline");
    });
    setLocale("es");
    await languageReady();
    expect(getLocale()).toBe("it");
    expect(translate("Jouer", "Play")).toBe("Gioca");
    // The choice stays, for the next page.
    const { getSettings } = await import("./settings/store.js");
    expect(getSettings().locale).toBe("es");
  });
});
