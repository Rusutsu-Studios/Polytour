import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as THREE from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BOARD } from "../../shared/board/index.js";
import { CARD_GROUND, cardSubject, SURPRISE_CARDS } from "../ui/CardArt.js";
import SpaceArt from "../ui/SpaceArt.js";
import { LOT_DEPTH, LOT_WIDTH, PAWN_BAND } from "./board-layout.js";
import { lotTexture, PIXELS_PER_UNIT } from "./board-textures.js";

const WIDTH = LOT_WIDTH * PIXELS_PER_UNIT;
const SURPRISE = BOARD.findIndex((tile) => tile.kind === "chance");
/** Half the height of a printed letter, for a font size of 1. */
const HALF_LETTER = 0.36;

type Mark = {
  readonly kind: "shape" | "text" | "picture";
  readonly fill: string;
  readonly text: string;
  readonly picture: unknown;
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
};

/** Prints a Surprise space on a canvas that only notes what is painted. */
function printed(pictures: readonly ImageBitmap[] | null) {
  const marks: Mark[] = [];
  const frames: THREE.Matrix3[] = [];
  let frame = new THREE.Matrix3();
  let path = [0, 0, 0, 0];
  const note = (
    kind: Mark["kind"],
    [x, y, width, height]: readonly number[],
    { text = "", picture = null as unknown } = {},
  ) => {
    const corners = [
      [x, y],
      [x + width, y],
      [x, y + height],
      [x + width, y + height],
    ].map(([across, down]) =>
      new THREE.Vector2(across, down).applyMatrix3(frame),
    );
    marks.push({
      kind,
      fill: context.fillStyle,
      text,
      picture,
      left: Math.min(...corners.map((corner) => corner.x)),
      right: Math.max(...corners.map((corner) => corner.x)),
      top: Math.min(...corners.map((corner) => corner.y)),
      bottom: Math.max(...corners.map((corner) => corner.y)),
    });
  };
  const size = () => Number(/([\d.]+)px/.exec(context.font)?.[1]);
  const move = (step: THREE.Matrix3) => {
    frame = frame.clone().multiply(step);
  };
  const context = {
    font: "",
    fillStyle: "",
    measureText: (text: string) => ({ width: text.length * 0.6 * size() }),
    save: () => frames.push(frame),
    restore: () => {
      frame = frames.pop() ?? frame;
    },
    translate: (x: number, y: number) =>
      move(new THREE.Matrix3().makeTranslation(x, y)),
    rotate: (turn: number) => move(new THREE.Matrix3().makeRotation(turn)),
    beginPath: () => undefined,
    clip: () => undefined,
    roundRect: (...box: number[]) => {
      path = box;
    },
    arc: (x: number, y: number, radius: number) => {
      path = [x - radius, y - radius, radius * 2, radius * 2];
    },
    fill: () => note("shape", path),
    fillRect: () => undefined,
    fillText: (text: string, x: number, y: number) => {
      const { width } = context.measureText(text);
      const half = HALF_LETTER * size();
      note("text", [x - width / 2, y - half, width, half * 2], { text });
    },
    drawImage: (picture: unknown, ...box: number[]) =>
      note("picture", box, { picture }),
  };
  vi.stubGlobal("document", {
    createElement: () => ({ width: 0, height: 0, getContext: () => context }),
  });
  lotTexture(SURPRISE, {
    amount: null,
    owner: null,
    locale: "fr",
    pictures,
  }).dispose();
  return marks;
}

/** Stands in for the pictures: each one only knows its card. */
const PICTURES = SURPRISE_CARDS.map(
  (card) => ({ card }) as unknown as ImageBitmap,
);

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("the cards printed on a Surprise space", () => {
  it("are the three cards that the interface shows, in the same order", () => {
    const fan = renderToStaticMarkup(
      createElement(SpaceArt, { kind: "chance" }),
    );
    const shown = [...fan.matchAll(/fill="(#\w{6})".*?href="([^"]+)"/g)];
    expect(shown.map(([, ground, href]) => [ground, href])).toEqual(
      SURPRISE_CARDS.map((card) => [CARD_GROUND[card], cardSubject(card)]),
    );

    const marks = printed(PICTURES);
    const pictures = marks.filter(({ kind }) => kind === "picture");
    expect(pictures.map(({ picture }) => picture)).toEqual(PICTURES);
    // Each subject lies on its own card, before the next card covers it.
    for (const [index, card] of SURPRISE_CARDS.entries()) {
      const ground = marks.findIndex(({ fill }) => fill === CARD_GROUND[card]);
      const subject = marks.indexOf(pictures[index]);
      const next = marks.findIndex(
        ({ fill }) => fill === CARD_GROUND[SURPRISE_CARDS[index + 1]],
      );
      expect(ground).toBeGreaterThanOrEqual(0);
      expect(subject).toBeGreaterThan(ground);
      if (next >= 0) expect(subject).toBeLessThan(next);
    }
  });

  it("show their colours and the question mark before any picture arrives", () => {
    const [plain, full] = [printed(null), printed(PICTURES)];
    expect(plain).toEqual(full.filter(({ kind }) => kind !== "picture"));
    for (const card of SURPRISE_CARDS)
      expect(plain.some(({ fill }) => fill === CARD_GROUND[card])).toBe(true);
    expect(plain.map(({ text }) => text).filter(Boolean)).toEqual([
      "?",
      "SURPRISE",
    ]);
  });

  it("stay between the edges of the space and above its name", () => {
    const marks = printed(null);
    const name = marks.find(({ text }) => text === "SURPRISE");
    if (!name) throw new Error("Expected the name of the space");
    const hand = marks.filter((mark) => mark !== name);
    for (const { left, right, top, bottom } of hand) {
      expect(left).toBeGreaterThan(8);
      expect(right).toBeLessThan(WIDTH - 4);
      expect(top).toBeGreaterThan(8);
      expect(bottom).toBeLessThan(name.top - 8);
    }
    expect(name.bottom).toBeLessThan((LOT_DEPTH - PAWN_BAND) * PIXELS_PER_UNIT);
  });
});

describe("the pictures of those cards", () => {
  it("are fetched and decoded once for every board", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      asked.push(url);
      return new Response(url);
    });
    vi.stubGlobal("createImageBitmap", async (blob: Blob) => ({
      of: await blob.text(),
    }));
    const { onSurprisePictures, surprisePictures } = await import(
      "./surprise-pictures.js"
    );
    const [home, match, gone] = [vi.fn(), vi.fn(), vi.fn()];
    onSurprisePictures(home);
    onSurprisePictures(match);
    onSurprisePictures(gone)();
    expect(surprisePictures()).toBeNull();
    await vi.waitFor(() => expect(home).toHaveBeenCalledOnce());
    expect(match).toHaveBeenCalledOnce();
    expect(gone).not.toHaveBeenCalled();
    const urls = SURPRISE_CARDS.map((card) => cardSubject(card));
    expect(surprisePictures()).toEqual(urls.map((of) => ({ of })));

    // A later board finds them there.
    const later = vi.fn();
    onSurprisePictures(later);
    expect(later).not.toHaveBeenCalled();
    expect(asked).toEqual(urls);
  });

  it("are asked for again by the next board when they do not arrive", async () => {
    const fetch = vi.fn().mockRejectedValue(new TypeError("offline"));
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("createImageBitmap", async () => ({}));
    const { onSurprisePictures, surprisePictures } = await import(
      "./surprise-pictures.js"
    );
    const leave = onSurprisePictures(() => undefined);
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(3));
    await Promise.resolve();
    leave();
    fetch.mockImplementation(async () => new Response());
    await vi.waitFor(() => {
      onSurprisePictures(() => undefined)();
      expect(surprisePictures()).toHaveLength(3);
    });
  });

  it("are asked for again while a board that came during the failure waits", async () => {
    vi.useFakeTimers();
    let drop: (() => void) | undefined;
    const fetch = vi.fn(
      () =>
        new Promise<Response>((_, reject) => {
          drop = () => reject(new TypeError("offline"));
        }),
    );
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("createImageBitmap", async () => ({}));
    const { onSurprisePictures, RETRY_DELAYS_MS, surprisePictures } =
      await import("./surprise-pictures.js");
    const leaveHome = onSurprisePictures(() => undefined);
    const match = vi.fn();
    onSurprisePictures(match);
    leaveHome();
    expect(fetch).toHaveBeenCalledTimes(3);

    drop?.();
    await vi.advanceTimersByTimeAsync(RETRY_DELAYS_MS[0] - 1);
    expect(fetch).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetch).toHaveBeenCalledTimes(6);
    // The second wait is longer; then the network is back.
    drop?.();
    fetch.mockImplementation(async () => new Response());
    await vi.advanceTimersByTimeAsync(RETRY_DELAYS_MS[1] - 1);
    expect(match).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(match).toHaveBeenCalledOnce();
    expect(surprisePictures()).toHaveLength(3);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("are given up after the last attempt, or when nobody waits for them", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockRejectedValue(new TypeError("offline"));
    vi.stubGlobal("fetch", fetch);
    const { onSurprisePictures, RETRY_DELAYS_MS } = await import(
      "./surprise-pictures.js"
    );
    const leave = onSurprisePictures(() => undefined);
    await vi.runAllTimersAsync();
    const asked = 3 * (1 + RETRY_DELAYS_MS.length);
    expect(fetch).toHaveBeenCalledTimes(asked);
    leave();

    const leaveAgain = onSurprisePictures(() => undefined);
    await vi.advanceTimersByTimeAsync(0);
    expect(fetch).toHaveBeenCalledTimes(asked + 3);
    expect(vi.getTimerCount()).toBe(1);
    leaveAgain();
    expect(vi.getTimerCount()).toBe(0);
  });
});
