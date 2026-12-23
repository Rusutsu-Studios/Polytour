import { type RefObject, useLayoutEffect, useRef } from "react";
import { NARROW } from "./sheet-dock.js";

/**
 * One movement for a sheet and the board that makes room for it: the same
 * length and curve, so the sheet never overtakes the board it pushes aside.
 */
export const SHEET_MOTION = {
  /** Seconds, for GSAP. */
  duration: 0.32,
  ease: (time: number) => 1 - (1 - time) ** 4,
} as const;
/** The same curve for the browser's own animations. */
const SHEET_EASING = "cubic-bezier(0.165, 0.84, 0.44, 1)";
export const EXIT_MS = 160;

/** Where a surface comes from: an edge of the window, or its own place. */
export type SheetOrigin = "left" | "right" | "bottom" | "centre";
/** Classes that name a live surface for the rest of the application. */
const LIVE_CLASSES = ["decision-panel", "decision-popup"];
/** Room for the shadow around a sheet that is cut at the tool rail. */
const SHADOW = 60;
/** From the tool rail to a sheet on the left. */
const RAIL_GAP = 8;

const still = () =>
  document.documentElement.dataset.reducedMotion === "true" ||
  typeof Element.prototype.animate !== "function";

function clearLeaving() {
  for (const ghost of document.querySelectorAll("[data-leaving]"))
    ghost.remove();
}

/** Slides a sheet in whole, never see-through, from the edge it belongs to. */
function enterSheet(node: HTMLElement, origin: SheetOrigin) {
  clearLeaving();
  if (origin === "centre" || still()) return;
  const edge = window.innerWidth <= NARROW ? "bottom" : origin;
  const cut = (left: string) =>
    `inset(-${SHADOW}px -${SHADOW}px -${SHADOW}px ${left})`;
  const from: Keyframe =
    edge === "bottom"
      ? { transform: "translateY(calc(100% + 24px))" }
      : edge === "right"
        ? { transform: "translateX(calc(100% + 24px))" }
        : // Out from behind the tool rail, which stays whole.
          {
            transform: `translateX(calc(-100% - ${RAIL_GAP}px))`,
            clipPath: cut("100%"),
          };
  node.animate(
    [
      from,
      edge === "left"
        ? { transform: "none", clipPath: cut(`-${RAIL_GAP}px`) }
        : { transform: "none" },
    ],
    { duration: SHEET_MOTION.duration * 1000, easing: SHEET_EASING },
  );
}

/**
 * A copy starts its animations again. This one takes them where the original
 * was, and tells how long the payoff of an answer still has to play.
 */
function carryOn(
  node: HTMLElement,
  originals: readonly Element[],
  copies: readonly Element[],
): number {
  let left = 0;
  for (const animation of node.getAnimations({ subtree: true })) {
    if (!(animation instanceof CSSAnimation)) continue;
    const { effect, animationName, currentTime } = animation;
    const target = effect instanceof KeyframeEffect ? effect.target : null;
    const twin = copies[target ? originals.indexOf(target) : -1]
      ?.getAnimations()
      .find(
        (other) =>
          other instanceof CSSAnimation &&
          other.animationName === animationName,
      );
    if (!twin || typeof currentTime !== "number") continue;
    twin.currentTime = currentTime;
    if (animationName.startsWith("payoff-"))
      left = Math.max(
        left,
        Number(effect?.getComputedTiming().endTime ?? 0) - currentTime,
      );
  }
  return left;
}

/**
 * Lets a surface go: React has already closed it, so focus and clicks belong
 * to what follows, and only a picture of it fades out.
 */
function leaveSheet(node: HTMLElement, origin: SheetOrigin, scrim: boolean) {
  const box = node.getBoundingClientRect();
  if (
    still() ||
    document.hidden ||
    node.dataset.faded !== undefined ||
    !box.width ||
    !box.height
  )
    return;
  const zoom = box.width / node.offsetWidth || 1;
  const ghost = document.createElement("div");
  for (const { name, value } of node.attributes)
    if (/^(class|style|open|data-(?!decision))/.test(name))
      ghost.setAttribute(name, value);
  ghost.classList.remove(...LIVE_CLASSES);
  for (const child of node.childNodes) ghost.append(child.cloneNode(true));
  // Drawings keep their ids: gradients and clips refer to them.
  for (const named of ghost.querySelectorAll("[id]"))
    if (!named.closest("svg")) named.removeAttribute("id");
  const originals = Array.from(node.querySelectorAll("*"));
  Object.assign(ghost.style, {
    position: "fixed",
    inset: "auto",
    top: `${box.top / zoom}px`,
    left: `${box.left / zoom}px`,
    width: `${node.offsetWidth}px`,
    height: `${node.offsetHeight}px`,
    maxHeight: "none",
    margin: "0",
    zoom: String(zoom),
  });
  ghost.inert = true;
  ghost.ariaHidden = "true";
  ghost.dataset.leaving = "";
  const parts = [ghost];
  if (scrim) {
    const veil = document.createElement("div");
    veil.className = "leaving-scrim";
    veil.dataset.leaving = "";
    parts.unshift(veil);
  }
  document.body.append(...parts);
  // A copy starts at its top and with the first answer of a list; the original
  // may have been scrolled, and may show another one.
  const copies = Array.from(ghost.querySelectorAll("*"));
  for (const [index, element] of originals.entries()) {
    const copy = copies[index];
    if (element.scrollTop) copy.scrollTop = element.scrollTop;
    if (
      element instanceof HTMLSelectElement &&
      copy instanceof HTMLSelectElement
    )
      copy.selectedIndex = element.selectedIndex;
  }
  const delay = carryOn(node, originals, copies);
  const away =
    origin === "centre"
      ? "translateY(8px)"
      : origin === "bottom" || window.innerWidth <= NARROW
        ? "translateY(16px)"
        : origin === "right"
          ? "translateX(16px)"
          : "translateX(-16px)";
  for (const part of parts) {
    const animation = part.animate(
      part === ghost
        ? [
            { opacity: 1, transform: "none" },
            { opacity: 0, transform: away },
          ]
        : [{ opacity: 1 }, { opacity: 0 }],
      { duration: EXIT_MS, delay, easing: "ease-in", fill: "forwards" },
    );
    const remove = () => part.remove();
    animation.finished.then(remove, remove);
  }
}

/**
 * The last moment of a card whose time runs out: it is gone when its time is,
 * not after.
 */
export function fadeMoment(node: HTMLElement | null) {
  if (!node || still()) return;
  node.dataset.faded = "";
  const timing: KeyframeAnimationOptions = {
    duration: EXIT_MS,
    easing: "ease-in",
    fill: "forwards",
  };
  node.animate([{}, { opacity: 0 }], timing);
  if (node.matches(":modal"))
    node.animate([{}, { opacity: 0 }], {
      ...timing,
      pseudoElement: "::backdrop",
    });
}

/**
 * Brings a sheet in and takes it away with the board. Both ends run beside
 * React: a player can always answer the next question at once.
 */
export function useSheetMotion(
  ref: RefObject<HTMLElement | null>,
  origin: SheetOrigin,
  { scrim = false, shown = true } = {},
) {
  const latest = useRef({ origin, scrim });
  latest.current = { origin, scrim };
  useLayoutEffect(() => {
    const node = ref.current;
    if (!shown || !node) return;
    enterSheet(node, latest.current.origin);
    return () => leaveSheet(node, latest.current.origin, latest.current.scrim);
  }, [ref, shown]);
}
