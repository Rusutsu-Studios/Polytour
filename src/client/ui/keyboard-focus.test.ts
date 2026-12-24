import { describe, expect, it } from "vitest";
import { ofName } from "../i18n.js";
import { followKeyboard, walksByKeyboard } from "./keyboard-focus.js";

/** The test runtime has no page, and its targets refuse capturing listeners. */
class Page extends EventTarget {
  capturing = 0;
  override addEventListener(
    type: string,
    listener: (event: Event) => void,
    capture?: unknown,
  ) {
    if (capture === true) this.capturing++;
    super.addEventListener(type, listener);
  }
  override removeEventListener(
    type: string,
    listener: (event: Event) => void,
    capture?: unknown,
  ) {
    if (capture === true) this.capturing--;
    super.removeEventListener(type, listener);
  }
}

const press = (page: EventTarget, key: string) =>
  page.dispatchEvent(Object.assign(new Event("keydown"), { key }));

describe("who the page moves the focus for", () => {
  it("follows the last thing pressed, and leaves the board its zoom keys", () => {
    const page = new Page();
    const stop = followKeyboard(page);
    // Dialogs keep their keys to themselves, so the page listens first.
    expect(page.capturing).toBe(2);
    expect(walksByKeyboard()).toBe(false);
    for (const key of ["+", "-", "0", "Escape", "a"]) press(page, key);
    expect(walksByKeyboard()).toBe(false);
    for (const key of ["Tab", "Enter", " "]) {
      press(page, key);
      expect(walksByKeyboard()).toBe(true);
      page.dispatchEvent(new Event("pointerdown"));
      expect(walksByKeyboard()).toBe(false);
    }
    press(page, "Tab");
    stop();
    expect(walksByKeyboard()).toBe(false);
    expect(page.capturing).toBe(0);
  });
});

describe("a French name after de", () => {
  it.each([
    ["Atlas", "d’Atlas"],
    ["Élodie", "d’Élodie"],
    ["Iris", "d’Iris"],
    ["Milo", "de Milo"],
    ["Hambourg", "de Hambourg"],
  ])("%s", (name, expected) => {
    expect(ofName(name)).toBe(expected);
  });
});
