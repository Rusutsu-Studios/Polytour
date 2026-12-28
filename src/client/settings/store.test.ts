import { afterEach, describe, expect, it, vi } from "vitest";

const KEY = "polytour.settings.v1";

async function setup({
  values = {},
  languages = ["en-GB"],
  unavailable = false,
  phone = false,
}: {
  values?: Record<string, string>;
  languages?: string[];
  unavailable?: boolean;
  phone?: boolean;
} = {}) {
  vi.resetModules();
  const saved = new Map(Object.entries(values));
  const storage = {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => saved.set(key, value),
  };
  const window = Object.assign(new EventTarget(), {
    localStorage: storage,
    // The device asks for less motion, as many desktops do on their own.
    matchMedia: (query: string) =>
      Object.assign(new EventTarget(), {
        matches: query === "(pointer: coarse)" ? phone : true,
      }),
    screen: phone ? { width: 390, height: 844 } : { width: 1920, height: 1080 },
  });
  const document = Object.assign(new EventTarget(), {
    documentElement: { dataset: {} as Record<string, string>, lang: "" },
    querySelector: () => null,
    querySelectorAll: () => [],
    title: "",
    hidden: false,
  });
  if (unavailable)
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new Error("Storage is blocked");
      },
    });
  vi.stubGlobal("window", window);
  vi.stubGlobal("document", document);
  vi.stubGlobal("navigator", { languages, language: languages[0] });
  const store = await import("./store.js");
  return {
    ...store,
    saved,
    document,
    storageEvent(key: string | null = KEY) {
      window.dispatchEvent(Object.assign(new Event("storage"), { key }));
    },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("local settings", () => {
  it("starts a phone without the shadows of a desktop, until its player asks for them", async () => {
    expect((await setup()).getSettings().graphics).toBe("high");
    const store = await setup({ phone: true });
    expect(store.getSettings().graphics).toBe("low");
    store.updateSettings({ graphics: "high" });
    const back = await setup({
      phone: true,
      values: Object.fromEntries(store.saved),
    });
    expect(back.getSettings().graphics).toBe("high");
  });
  it.each(["potato", "toaster"] as const)(
    "persists the %s graphics and restores them without changing other preferences",
    async (graphics) => {
      const store = await setup();
      store.updateSettings({ graphics, boardZoom: 1.2 });
      const saved = store.saved.get(KEY);
      expect(JSON.parse(saved ?? "null")).toMatchObject({ graphics });
      const restored = await setup({ values: { [KEY]: saved ?? "" } });
      expect(restored.getSettings()).toEqual(store.getSettings());
      restored.updateSettings({ graphics: "low" });
      expect(restored.getSettings()).toMatchObject({
        graphics: "low",
        boardZoom: 1.2,
        locale: "en",
      });
    },
  );

  it("remembers the chosen board center and falls back to the garden", async () => {
    const store = await setup();
    const changed = vi.fn();
    store.subscribeSettings(changed);
    store.updateSettings({ boardCenter: "map" });
    expect(changed).toHaveBeenCalledOnce();
    const saved = store.saved.get(KEY) ?? "";
    const restored = await setup({ values: { [KEY]: saved } });
    expect(restored.getSettings().boardCenter).toBe("map");
    // Another preference leaves the choice alone.
    restored.updateSettings({ muted: true });
    expect(JSON.parse(restored.saved.get(KEY) ?? "null")).toMatchObject({
      boardCenter: "map",
      boardCenterChosen: true,
    });
    // A save from before this choice, or from a center that no longer exists.
    for (const boardCenter of [undefined, "volcano"]) {
      const value = JSON.stringify({ ...JSON.parse(saved), boardCenter });
      const old = await setup({ values: { [KEY]: value } });
      expect(old.getSettings().boardCenter).toBe("garden");
    }
  });

  it("follows the default center until the player picks one", async () => {
    const fresh = await setup();
    fresh.updateSettings({ boardZoom: 1.2 });
    expect(JSON.parse(fresh.saved.get(KEY) ?? "null")).toMatchObject({
      boardCenter: "garden",
      boardCenterChosen: false,
    });
    fresh.updateSettings({ boardCenter: "town" });
    const chosen = JSON.parse(fresh.saved.get(KEY) ?? "null");
    const load = async (saved: object) => {
      const value = JSON.stringify({ version: 1, ...saved });
      return (await setup({ values: { [KEY]: value } })).getSettings();
    };
    // An earlier default, written down along with another preference.
    expect(await load({ boardCenter: "town" })).toMatchObject({
      boardCenter: "garden",
      boardCenterChosen: false,
    });
    expect(
      await load({ boardCenter: "sky", boardCenterChosen: false }),
    ).toMatchObject({ boardCenter: "garden" });
    // Any other center can only have been picked.
    expect(await load({ boardCenter: "sky" })).toMatchObject({
      boardCenter: "sky",
      boardCenterChosen: true,
    });
    expect((await load(chosen)).boardCenter).toBe("town");
  });

  it("keeps the French fallback outside a browser even when navigator exists", async () => {
    vi.resetModules();
    vi.stubGlobal("window", undefined);
    vi.stubGlobal("document", undefined);
    vi.stubGlobal("navigator", { languages: ["en-GB"], language: "en-GB" });
    const store = await import("./store.js");
    expect(store.getSettings().locale).toBe("fr");
  });

  it("migrates the existing choices and leaves their keys in place", async () => {
    const legacy = {
      "polytour.lowGraphics": "true",
      "polytour.reducedMotion": "false",
      "polytour.locale": "fr",
    };
    const store = await setup({ values: legacy });
    expect(store.getSettings()).toEqual({
      version: 1,
      graphics: "low",
      boardCenter: "garden",
      boardCenterChosen: false,
      boardZoom: 1,
      boardViewLocked: false,
      locale: "fr",
      muted: false,
      musicVolume: 0.5,
      soundVolume: 0.7,
    });
    expect(JSON.parse(store.saved.get(KEY) ?? "null")).toEqual(
      store.getSettings(),
    );
    for (const [key, value] of Object.entries(legacy))
      expect(store.saved.get(key)).toBe(value);
    expect(store.getReducedMotion()).toBe(false);
  });

  it("keeps the browser's first supported language and every animation by default", async () => {
    const store = await setup({
      languages: ["pt-PT", "fr-CH", "de-CH", "en-GB"],
    });
    expect(store.getSettings()).toMatchObject({
      graphics: "high",
      boardZoom: 1,
      locale: "fr",
    });
    expect(store.getReducedMotion()).toBe(false);
    expect(store.document.documentElement.dataset.reducedMotion).toBe("false");
  });

  it("uses safe defaults for malformed and future versions without replacing the saved record", async () => {
    for (const value of [
      "{broken",
      "null",
      "[]",
      JSON.stringify({ version: 2, graphics: "low" }),
    ]) {
      const store = await setup({ values: { [KEY]: value } });
      expect(store.getSettings()).toEqual({
        version: 1,
        graphics: "high",
        boardCenter: "garden",
        boardCenterChosen: false,
        boardZoom: 1,
        boardViewLocked: false,
        locale: "en",
        muted: false,
        musicVolume: 0.5,
        soundVolume: 0.7,
      });
      expect(store.saved.get(KEY)).toBe(value);
    }
  });

  it("validates each stored field and clamps valid zoom numbers to the existing limits", async () => {
    const store = await setup({
      values: {
        [KEY]: JSON.stringify({
          version: 1,
          graphics: "ultra",
          boardZoom: "1.2",
          boardViewLocked: "yes",
          locale: "pt",
        }),
      },
    });
    expect(store.getSettings()).toMatchObject({
      graphics: "high",
      boardCenter: "garden",
      boardZoom: 1,
      boardViewLocked: false,
      locale: "en",
    });
    store.updateSettings({ boardViewLocked: true });
    expect(store.getSettings().boardViewLocked).toBe(true);
    store.updateSettings({ boardZoom: 99 });
    expect(store.getSettings().boardZoom).toBe(2);
    store.updateSettings({ boardZoom: -99 });
    expect(store.getSettings().boardZoom).toBe(0.8);
    store.updateSettings({ boardZoom: Number.NaN });
    expect(store.getSettings().boardZoom).toBe(0.8);
    store.updateSettings({ boardZoom: Number.POSITIVE_INFINITY });
    expect(store.getSettings().boardZoom).toBe(0.8);
  });

  it("remembers the mute and both volumes, within the sliders' range", async () => {
    const store = await setup();
    const listener = vi.fn();
    store.subscribeSettings(listener);
    store.updateSettings({ muted: true });
    store.updateSettings({ musicVolume: 0.25, soundVolume: 7 });
    expect(listener).toHaveBeenCalledTimes(2);
    const saved = store.saved.get(KEY) ?? "";
    const reloaded = await setup({ values: { [KEY]: saved } });
    expect(reloaded.getSettings()).toMatchObject({
      muted: true,
      musicVolume: 0.25,
      soundVolume: 1,
    });
    reloaded.updateSettings({ musicVolume: Number.NaN, soundVolume: -1 });
    expect(reloaded.getSettings()).toMatchObject({
      musicVolume: 0.25,
      soundVolume: 0,
    });
  });

  it("gives settings saved before the game had sound the default volumes", async () => {
    const store = await setup({
      values: { [KEY]: JSON.stringify({ version: 1, graphics: "low" }) },
    });
    expect(store.getSettings()).toMatchObject({
      graphics: "low",
      muted: false,
      musicVolume: 0.5,
      soundVolume: 0.7,
    });
  });

  it("applies preferences in memory even when storage is unavailable", async () => {
    const store = await setup({ unavailable: true });
    const listener = vi.fn();
    store.subscribeSettings(listener);
    expect(() =>
      store.updateSettings({
        locale: "fr",
        graphics: "low",
        boardZoom: 1.2,
      }),
    ).not.toThrow();
    expect(store.getSettings()).toMatchObject({
      locale: "fr",
      graphics: "low",
      boardZoom: 1.2,
    });
    expect(listener).toHaveBeenCalledOnce();
  });

  it("saves all preferences and notifies subscribers only when the snapshot changes", async () => {
    const store = await setup();
    const listener = vi.fn();
    const unsubscribe = store.subscribeSettings(listener);
    const initial = store.getSettings();
    store.updateSettings({ graphics: "high" });
    expect(store.getSettings()).toBe(initial);
    expect(listener).not.toHaveBeenCalled();
    store.updateSettings({ graphics: "low", boardZoom: 1.1 });
    expect(listener).toHaveBeenCalledOnce();
    expect(JSON.parse(store.saved.get(KEY) ?? "null")).toEqual(
      store.getSettings(),
    );
    unsubscribe();
    store.updateSettings({ locale: "fr" });
    expect(listener).toHaveBeenCalledOnce();
  });

  it("applies changes from another tab and handles a storage clear", async () => {
    const store = await setup();
    const listener = vi.fn();
    store.subscribeSettings(listener);
    store.saved.set(
      KEY,
      JSON.stringify({
        ...store.getSettings(),
        graphics: "potato",
        locale: "fr",
        boardZoom: 1.2,
      }),
    );
    store.storageEvent("unrelated");
    expect(listener).not.toHaveBeenCalled();
    store.storageEvent();
    expect(store.getSettings()).toMatchObject({
      graphics: "potato",
      locale: "fr",
      boardZoom: 1.2,
    });
    expect(listener).toHaveBeenCalledOnce();
    expect(store.document.documentElement.dataset.reducedMotion).toBe("true");
    store.saved.clear();
    store.storageEvent(null);
    expect(store.getSettings()).toMatchObject({
      graphics: "high",
      locale: "en",
      boardZoom: 1,
    });
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("shows every animation, except on Potato PC and in 2D", async () => {
    // An answer saved when the game still asked no longer counts.
    const store = await setup({
      values: { [KEY]: JSON.stringify({ version: 1, reducedMotion: "on" }) },
    });
    const listener = vi.fn();
    store.subscribeReducedMotion(listener);
    expect(store.getReducedMotion()).toBe(false);
    expect(store.getSettings()).not.toHaveProperty("reducedMotion");
    store.updateSettings({ graphics: "low" });
    expect(store.getReducedMotion()).toBe(false);
    expect(listener).not.toHaveBeenCalled();
    store.updateSettings({ graphics: "potato" });
    expect(store.getReducedMotion()).toBe(true);
    expect(store.document.documentElement.dataset.reducedMotion).toBe("true");
    store.updateSettings({ graphics: "toaster" });
    expect(store.getReducedMotion()).toBe(true);
    store.updateSettings({ graphics: "high" });
    expect(store.getReducedMotion()).toBe(false);
    expect(store.document.documentElement.dataset.reducedMotion).toBe("false");
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("preserves a page's title when unrelated preferences change", async () => {
    const store = await setup();
    await import("../i18n.js");
    expect(store.document.title).toBe(
      "Polytour - Online Multiplayer Board Game",
    );
    const pageTitle = "404 · You've taken a wrong turn · Polytour";
    store.document.title = pageTitle;
    store.updateSettings({
      graphics: "low",
      boardZoom: 1.2,
    });
    expect(store.document.title).toBe(pageTitle);
    store.saved.set(
      KEY,
      JSON.stringify({
        ...store.getSettings(),
        graphics: "high",
        boardZoom: 1.1,
      }),
    );
    store.storageEvent();
    expect(store.document.title).toBe(pageTitle);
    store.updateSettings({ locale: "fr" });
    expect(store.document.title).toBe(
      "Polytour - Jeu de plateau multijoueur en ligne",
    );
    expect(store.document.documentElement.lang).toBe("fr");
  });

  it("keeps language metadata and Director motion on the same preference store", async () => {
    const store = await setup();
    const { getLocale, setLocale, translate } = await import("../i18n.js");
    const { director } = await import("../director/director.js");
    setLocale("fr");
    expect(getLocale()).toBe("fr");
    expect(store.getSettings().locale).toBe("fr");
    expect(translate("Bonjour", "Hello")).toBe("Bonjour");
    expect(store.document.documentElement.lang).toBe("fr");
    store.updateSettings({ graphics: "potato" });
    expect(director.getSnapshot().reducedMotion).toBe(true);
    store.saved.set(
      KEY,
      JSON.stringify({
        ...store.getSettings(),
        graphics: "high",
        locale: "en",
      }),
    );
    store.storageEvent();
    expect(getLocale()).toBe("en");
    expect(store.document.documentElement.lang).toBe("en");
    expect(director.getSnapshot().reducedMotion).toBe(false);
  });
});
