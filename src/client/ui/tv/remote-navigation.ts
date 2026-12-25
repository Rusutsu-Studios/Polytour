import { startWalking } from "../keyboard-focus.js";

/** The keys of a remote control, besides OK, which presses the focused button. */
export type Direction = "up" | "down" | "left" | "right";
export type Box = Pick<DOMRect, "left" | "top" | "right" | "bottom">;

const DIRECTIONS: Readonly<Partial<Record<string, Direction>>> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
};
export const directionOf = (key: string): Direction | null =>
  DIRECTIONS[key] ?? null;

/** Neighbours may overlap by a few pixels, a tilted one more. */
const OVERLAP = 0.35;
/** A step to the side costs more than one straight ahead. */
const ASIDE = 3;

/**
 * Which box an arrow leads to from `from`, or -1 at the edge of the page: the
 * nearest one on that side, preferably straight ahead.
 */
export function nextInDirection(
  from: Box,
  boxes: readonly Box[],
  direction: Direction,
): number {
  // Every direction reads as "towards higher numbers" along its own axis.
  const across = direction === "left" || direction === "right";
  const back = direction === "left" || direction === "up";
  const along = (box: Box): [number, number] => {
    const [start, end] = across ? [box.left, box.right] : [box.top, box.bottom];
    return back ? [-end, -start] : [start, end];
  };
  const aside = (box: Box): [number, number] =>
    across ? [box.top, box.bottom] : [box.left, box.right];
  const [near, far] = along(from);
  const [low, high] = aside(from);
  let best = -1;
  let shortest = Number.POSITIVE_INFINITY;
  boxes.forEach((box, index) => {
    const [start, end] = along(box);
    const slack = Math.min(far - near, end - start) * OVERLAP;
    if (start < far - slack || end <= far) return;
    const [boxLow, boxHigh] = aside(box);
    const gap = Math.max(0, boxLow - high, low - boxHigh);
    const drift = Math.abs((boxLow + boxHigh) / 2 - (low + high) / 2);
    const distance = Math.max(0, start - far) + gap * ASIDE + drift * 0.2;
    if (distance < shortest) {
      shortest = distance;
      best = index;
    }
  });
  return best;
}

const FOCUSABLE =
  "button, a[href], input, select, textarea, summary, [tabindex='0']";
/**
 * The board and the players are looked at, not walked through: they are only in
 * the way of the arrows, unless a space has to be chosen.
 */
const IN_THE_WAY =
  ".canvas-layer, .flat-board button:not([data-sale], [data-pick]), .player-lots, .network-status";

/** The dialog over everything else, or the whole page. */
function scope(): ParentNode & Partial<HTMLElement> {
  let open: NodeListOf<HTMLElement>;
  try {
    open = document.querySelectorAll<HTMLElement>("dialog:modal");
  } catch {
    // Televisions from before 2022 do not know this selector.
    open = document.querySelectorAll<HTMLElement>("dialog[open]");
  }
  return open[open.length - 1] ?? document;
}

function reachable(element: HTMLElement): boolean {
  if (element.matches(IN_THE_WAY) || element.closest("[inert]")) return false;
  if (element.tabIndex < 0 || element.matches(":disabled")) return false;
  // Nothing inside a panel lies beside it: its own controls are the stops.
  if (element.matches("[role='tabpanel']") && element.querySelector(FOCUSABLE))
    return false;
  // One stop per choice: the arrows left and right change it from there.
  if (element instanceof HTMLInputElement && element.type === "radio") {
    const chosen = element.form
      ? element.form.elements.namedItem(element.name)
      : null;
    const group =
      chosen instanceof RadioNodeList
        ? [...chosen]
        : [
            ...document.querySelectorAll(
              `input[type="radio"][name="${CSS.escape(element.name)}"]`,
            ),
          ];
    if (
      !element.checked &&
      group.some((each) => each instanceof HTMLInputElement && each.checked)
    )
      return false;
  }
  return (
    element.getClientRects().length > 0 &&
    getComputedStyle(element).visibility !== "hidden"
  );
}

/**
 * Where a stop is found: a choice at the label that draws it, and the open tab
 * anywhere on its row, since the others only answer from there.
 */
function boxOf(element: HTMLElement): Box {
  const drawn =
    element instanceof HTMLInputElement &&
    (element.type === "radio" || element.type === "checkbox")
      ? element.closest("label")
      : element.closest("[role='tablist']");
  return (drawn ?? element).getBoundingClientRect();
}

/** Where the arrows start when nothing has the focus. */
function firstStop(stops: readonly HTMLElement[]): HTMLElement | undefined {
  return (
    stops.find((stop) => stop.matches("[data-tv-first]")) ??
    stops.find((stop) =>
      stop.matches(".button.primary:not([aria-disabled='true'])"),
    ) ??
    stops[0]
  );
}

/** Whether this field needs the arrow for itself. */
function keepsArrow(element: Element, direction: Direction): boolean {
  const across = direction === "left" || direction === "right";
  if (element instanceof HTMLTextAreaElement) return true;
  if (!(element instanceof HTMLInputElement)) return false;
  if (!across) return false;
  if (element.type === "range" || element.type === "radio") return true;
  if (element.type === "checkbox") return false;
  // The caret first, then the way out at either end of the text.
  const { selectionStart, selectionEnd, value } = element;
  if (selectionStart === null || selectionStart !== selectionEnd) return true;
  return direction === "left"
    ? selectionStart > 0
    : selectionStart < value.length;
}

/** Long texts, such as the rules, have nothing to focus: the arrows move them. */
function scroll(root: ParentNode, direction: Direction): boolean {
  if (direction !== "up" && direction !== "down") return false;
  const page = root === document ? null : (root as HTMLElement);
  if (!page) return false;
  const text = [page, ...page.querySelectorAll<HTMLElement>("*")].find(
    (element) =>
      element.scrollHeight > element.clientHeight + 4 &&
      /auto|scroll/.test(getComputedStyle(element).overflowY),
  );
  if (!text) return false;
  const before = text.scrollTop;
  text.scrollTop += (direction === "up" ? -1 : 1) * text.clientHeight * 0.4;
  return text.scrollTop !== before;
}

function move(direction: Direction): boolean {
  const root = scope();
  const held = document.activeElement;
  const from =
    held instanceof HTMLElement && held !== document.body && root.contains(held)
      ? held
      : null;
  const stops = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (stop) => stop !== from && reachable(stop),
  );
  // A place where the focus only waits, or a board, points nowhere.
  if (!from?.matches(FOCUSABLE) || from.matches(IN_THE_WAY)) {
    const first = firstStop(stops);
    if (!first) return scroll(root, direction);
    startWalking();
    first.focus();
    return true;
  }
  const boxes = stops.map(boxOf);
  const own = from.matches("[role='tab']")
    ? from.getBoundingClientRect()
    : boxOf(from);
  const next = nextInDirection(own, boxes, direction);
  if (next < 0) return scroll(root, direction);
  startWalking();
  stops[next].focus();
  return true;
}

/**
 * OK opens a list, which a browser with a keyboard does with other keys. One
 * that cannot be told to goes on to the next choice instead.
 */
function openList(list: HTMLSelectElement) {
  try {
    list.showPicker();
  } catch {
    const open = [...list.options].filter((option) => !option.disabled);
    const at = open.findIndex((option) => option.selected);
    list.value = open[(at + 1) % open.length]?.value ?? list.value;
    list.dispatchEvent(new Event("change", { bubbles: true }));
  }
}

/**
 * Walks through the page with the four arrows of a remote control, until the
 * returned function is called. A component that answers an arrow itself comes
 * first.
 */
export function followRemote(): () => void {
  const pressed = (event: KeyboardEvent) => {
    if (event.key === "Enter" && event.target instanceof HTMLSelectElement) {
      event.preventDefault();
      return openList(event.target);
    }
    const direction = directionOf(event.key);
    if (!direction || event.defaultPrevented) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    if (event.target instanceof Element && keepsArrow(event.target, direction))
      return;
    if (move(direction)) event.preventDefault();
  };
  // Tabs in a column answer all four arrows, which would keep the remote among
  // them: the ones that point at the page beside them lead there.
  const leaveTabs = (event: KeyboardEvent) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    if (!(event.target instanceof Element)) return;
    if (!event.target.closest("[role='tab']")) return;
    event.stopPropagation();
    pressed(event);
  };
  window.addEventListener("keydown", pressed);
  window.addEventListener("keydown", leaveTabs, true);
  return () => {
    window.removeEventListener("keydown", pressed);
    window.removeEventListener("keydown", leaveTabs, true);
  };
}
