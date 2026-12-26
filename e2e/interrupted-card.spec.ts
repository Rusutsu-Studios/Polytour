import { expect, type Page } from "@playwright/test";
import { type BuildLevel, getBoard, SEATS } from "../src/shared/board/index.js";
import type { PublicState } from "../src/shared/engine/index.js";
import { countFrames } from "./frames.js";
import { tableOfEight } from "./table-of-eight.js";
import { test } from "./test.js";

// Low graphics: the board stands still, so two pictures of it can be compared.
test.use({ viewport: { width: 1280, height: 720 }, lowGraphics: true });

/** The difference between two colours, out of 255, that a pale print or a lost dot makes. */
const VISIBLE = 32;

/**
 * The graphics card of a television, which can be interrupted in the middle of a
 * picture. "one-depth": it keeps a single depth for the four samples of a pixel,
 * here before everything it paints. "no-test": it comes back from the shadows without
 * its depth test. The browser does not know, and only tells the card what is different
 * from the last time, when it paints: to turn the test off and on again tells it nothing.
 */
type Card = "good" | "one-depth" | "no-test";
/**
 * A picture that the card puts down before it paints this one of its meshes, counted
 * from the first, and takes up again without its depth. "no-test": all that comes next is
 * painted as if there was none. "no-writes": what comes next is hidden by what was there,
 * but by nothing newer. "lost": the depth starts again from nothing.
 */
type Cut = { at: number; what: "no-test" | "no-writes" | "lost" };
type Television = Window & {
  polytourCard: Card;
  polytourCut: Cut | null;
  /** How many meshes the picture has so far. */
  polytourMeshes: number;
};

function interruptedCard(page: Page) {
  return page.addInitScript(() => {
    const surface = window as unknown as Television;
    surface.polytourCard = "good";
    surface.polytourCut = null;
    surface.polytourMeshes = 0;
    const GL = WebGL2RenderingContext.prototype;
    const {
      drawArrays: paint,
      useProgram: choose,
      enable,
      disable,
      clear,
    } = GL;
    type Copy = {
      program: WebGLProgram;
      texture: WebGLTexture;
      framebuffer: WebGLFramebuffer;
    };
    const copies = new WeakMap<WebGL2RenderingContext, Copy>();
    const makeCopy = (gl: WebGL2RenderingContext): Copy => {
      const program = gl.createProgram();
      for (const [type, source] of [
        [
          gl.VERTEX_SHADER,
          `#version 300 es
          void main() {
            gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0., 1.);
          }`,
        ],
        [
          gl.FRAGMENT_SHADER,
          `#version 300 es
          precision highp float;
          uniform highp sampler2D depth;
          void main() { gl_FragDepth = texelFetch(depth, ivec2(gl_FragCoord.xy), 0).r; }`,
        ],
      ] as const) {
        const shader = gl.createShader(type) as WebGLShader;
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
      }
      gl.linkProgram(program);
      return {
        program,
        texture: gl.createTexture(),
        framebuffer: gl.createFramebuffer(),
      };
    };
    /** Writes the depth of the first sample of each pixel to all of them. */
    const keepOneDepth = (gl: WebGL2RenderingContext) => {
      const { drawingBufferWidth: width, drawingBufferHeight: height } = gl;
      const program = gl.getParameter(gl.CURRENT_PROGRAM);
      const vertices = gl.getParameter(gl.VERTEX_ARRAY_BINDING);
      const unit = gl.getParameter(gl.ACTIVE_TEXTURE);
      const compare = gl.getParameter(gl.DEPTH_FUNC);
      const writes = gl.getParameter(gl.DEPTH_WRITEMASK);
      const colors = gl.getParameter(gl.COLOR_WRITEMASK);
      const on = [
        gl.DEPTH_TEST,
        gl.CULL_FACE,
        gl.BLEND,
        gl.POLYGON_OFFSET_FILL,
      ].map((state) => [state, gl.isEnabled(state)] as const);
      gl.activeTexture(gl.TEXTURE0);
      const texture = gl.getParameter(gl.TEXTURE_BINDING_2D);
      const sampler = gl.getParameter(gl.SAMPLER_BINDING);

      const copy = copies.get(gl) ?? makeCopy(gl);
      copies.set(gl, copy);
      gl.bindSampler(0, null);
      gl.bindTexture(gl.TEXTURE_2D, copy.texture);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.DEPTH24_STENCIL8,
        width,
        height,
        0,
        gl.DEPTH_STENCIL,
        gl.UNSIGNED_INT_24_8,
        null,
      );
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, copy.framebuffer);
      gl.framebufferTexture2D(
        gl.DRAW_FRAMEBUFFER,
        gl.DEPTH_STENCIL_ATTACHMENT,
        gl.TEXTURE_2D,
        copy.texture,
        0,
      );
      gl.blitFramebuffer(
        0,
        0,
        width,
        height,
        0,
        0,
        width,
        height,
        gl.DEPTH_BUFFER_BIT,
        gl.NEAREST,
      );
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
      for (const [state] of on) disable.call(gl, state);
      enable.call(gl, gl.DEPTH_TEST);
      gl.depthFunc(gl.ALWAYS);
      gl.depthMask(true);
      gl.colorMask(false, false, false, false);
      choose.call(gl, copy.program);
      gl.bindVertexArray(null);
      paint.call(gl, gl.TRIANGLES, 0, 3);

      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.bindSampler(0, sampler);
      gl.activeTexture(unit);
      choose.call(gl, program);
      gl.bindVertexArray(vertices);
      gl.colorMask(...(colors as [boolean, boolean, boolean, boolean]));
      gl.depthMask(writes);
      gl.depthFunc(compare);
      for (const [state, was] of on) (was ? enable : disable).call(gl, state);
    };
    /** The depth test as the page wants it, and as the browser last told the card. */
    const tests = new WeakMap<
      WebGL2RenderingContext,
      { wanted: boolean; told: boolean }
    >();
    const testOf = (gl: WebGL2RenderingContext) => {
      const test = tests.get(gl) ?? { wanted: false, told: false };
      tests.set(gl, test);
      return test;
    };
    GL.enable = function (state) {
      if (state === this.DEPTH_TEST) testOf(this).wanted = true;
      else enable.call(this, state);
    };
    GL.disable = function (state) {
      if (state === this.DEPTH_TEST) testOf(this).wanted = false;
      else disable.call(this, state);
    };
    const tellTheCard = (gl: WebGL2RenderingContext) => {
      const test = testOf(gl);
      if (test.wanted === test.told) return;
      test.told = test.wanted;
      (test.wanted ? enable : disable).call(gl, gl.DEPTH_TEST);
    };
    const onScreen = (gl: WebGL2RenderingContext) =>
      gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING) === null;
    /** Paints one mesh, with the depth that the cut has left. */
    const paintMesh = (gl: WebGL2RenderingContext, paintIt: () => void) => {
      const cut = surface.polytourCut;
      const mesh = surface.polytourMeshes++;
      if (!cut || mesh < cut.at) return paintIt();
      const writes = gl.getParameter(gl.DEPTH_WRITEMASK) as boolean;
      if (cut.what === "lost" && mesh === cut.at) {
        gl.depthMask(true);
        clear.call(gl, gl.DEPTH_BUFFER_BIT);
        gl.depthMask(writes);
      }
      if (cut.what === "no-writes") gl.depthMask(false);
      if (cut.what === "no-test") disable.call(gl, gl.DEPTH_TEST);
      paintIt();
      gl.depthMask(writes);
      if (testOf(gl).told) enable.call(gl, gl.DEPTH_TEST);
    };
    const interrupted = <Args extends unknown[]>(
      target: object,
      name: string,
      context?: WebGL2RenderingContext,
    ) => {
      const calls = target as Record<string, (...args: Args) => void>;
      const call = calls[name];
      calls[name] = function (this: WebGL2RenderingContext, ...args: Args) {
        const gl = context ?? this;
        tellTheCard(gl);
        if (surface.polytourCard === "one-depth" && onScreen(gl))
          keepOneDepth(gl);
        if (!onScreen(gl)) return call.apply(this, args);
        paintMesh(gl, () => call.apply(this, args));
      };
    };
    for (const name of [
      "drawArrays",
      "drawElements",
      "drawArraysInstanced",
      "drawElementsInstanced",
    ])
      interrupted(GL, name);
    const getExtension = GL.getExtension as (name: string) => object | null;
    GL.clear = function (mask) {
      tellTheCard(this);
      clear.call(this, mask);
      if (!onScreen(this)) return;
      surface.polytourMeshes = 0;
      if (surface.polytourCard === "no-test")
        disable.call(this, this.DEPTH_TEST);
    };
    // The buildings are painted several at a time.
    const known = new WeakSet<object>();
    GL.getExtension = function (this: WebGL2RenderingContext, name: string) {
      const extension = getExtension.call(this, name);
      if (name === "WEBGL_multi_draw" && extension && !known.has(extension)) {
        known.add(extension);
        interrupted(extension, "multiDrawElementsWEBGL", this);
      }
      return extension;
    } as typeof GL.getExtension;
  });
}

/** How many pixels of a picture have clearly changed, in percent. */
const changed = (page: Page, before: Buffer, after: Buffer) =>
  page.evaluate(
    async ({ pictures, visible }) => {
      const [a, b] = await Promise.all(
        pictures.map(async (picture) => {
          const bytes = Uint8Array.from(atob(picture), (byte) =>
            byte.charCodeAt(0),
          );
          const image = await createImageBitmap(new Blob([bytes]));
          const { width, height } = image;
          const context = new OffscreenCanvas(width, height).getContext("2d");
          context?.drawImage(image, 0, 0);
          return context?.getImageData(0, 0, width, height).data ?? [];
        }),
      );
      let count = 0;
      for (let at = 0; at < a.length; at += 4)
        if (
          [0, 1, 2].some(
            (channel) => Math.abs(a[at + channel] - b[at + channel]) > visible,
          )
        )
          count++;
      return (count * 400) / a.length;
    },
    {
      pictures: [before, after].map((picture) => picture.toString("base64")),
      visible: VISIBLE,
    },
  );

/** The browser of an LG television of 2025, as LG documents it. */
const TELEVISION =
  "Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.270 Safari/537.36 WebAppManager";

// A television paints the base of the board first, and a computer paints it last.
// Without its layers the board changes by 4 to 5 percent. With them, only the thin lines
// between the spaces do: a quarter of one percent with the base first, half with it last.
for (const [device, userAgent, limit] of [
  ["a computer", undefined, 1],
  ["a television", TELEVISION, 0.5],
] as const)
  test.describe(`on ${device}`, () => {
    if (userAgent) test.use({ userAgent });

    test("an interrupted graphics card keeps the prints, the dots and the houses", async ({
      page,
    }) => {
      await interruptedCard(page);
      const board = await countFrames(page);
      await page.goto("/");
      const place = page.locator(".welcome-board-preview");
      await expect(
        place.locator('.canvas-layer[data-scene-ready="true"]'),
      ).toBeVisible({ timeout: 60_000 });
      const picture = async (card: Card) => {
        await page.evaluate((value) => {
          (window as unknown as Television).polytourCard = value;
        }, card);
        // A new size and back: the still board paints itself again.
        for (const width of [1300, 1280]) {
          await page.setViewportSize({ width, height: 720 });
          await board.rests();
        }
        return place.screenshot();
      };
      const good = await picture("good");
      expect(
        await changed(page, good, await picture("one-depth")),
      ).toBeLessThan(limit);
      expect(await changed(page, good, await picture("no-test"))).toBeLessThan(
        limit,
      );
      expect(await changed(page, good, await picture("good"))).toBe(0);
    });
  });

/** A match with something on every side of the board: cities, money, cards, a host. */
function busyBoard(state: PublicState): PublicState {
  const board = getBoard(state.config.boardRule);
  const levels: readonly BuildLevel[] = [1, 2, 3, 4, 0, 3, 4];
  let built = 0;
  const properties = state.properties.map((property) => {
    if (board[property.tile].kind !== "city") return property;
    const owner = SEATS[built % 4];
    return { ...property, owner, level: levels[built++ % 7] };
  });
  return {
    ...state,
    round: 5,
    properties,
    championshipHost: { tile: 21, multiplier: 3 },
    players: state.players.map((player) => ({
      ...player,
      position: [3, 0, 8, 13, 16, 19, 24, 29][player.seat],
      laps: 3,
      properties: properties
        .filter(({ owner }) => owner === player.seat)
        .map(({ tile }) => tile),
      heldCards: player.seat % 3 === 1 ? ["Escape"] : [],
    })),
  };
}

// In the order of a computer up to 2.7 percent of this picture is wrong: straps over the
// notes, the stadium without its front, a grey veil over the spaces. In the order of a
// television it is less than half a percent: the pieces of those who wait are darker, and
// the glow of the cup lies over it. The rest is a pixel here and there.
// A depth that starts again from nothing costs a tenth of a percent, instead of 0.6.
test.describe("a match on a television", () => {
  // High graphics, as a television starts: with the shadows, and all that lives.
  test.use({ userAgent: TELEVISION, lowGraphics: false });

  test("a picture cut anywhere still has everything in its place", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await interruptedCard(page);
    await page.addInitScript(() =>
      localStorage.setItem(
        "polytour.settings.v1",
        '{"version":1,"graphics":"high","locale":"fr"}',
      ),
    );
    await tableOfEight(page, busyBoard);
    await expect(
      page.locator('.canvas-layer[data-scene-ready="true"]'),
    ).toBeVisible({ timeout: 60_000 });
    /**
     * How much of the board is clearly wrong with each of these cuts, in percent. The
     * pictures are painted one after the other in one go: nothing moves in between.
     */
    const wrong = (cuts: Cut[]) =>
      page.evaluate(
        async ({ cuts, visible }) => {
          const modulePath = performance
            .getEntriesByType("resource")
            .find((entry) =>
              entry.name.includes("/@react-three_fiber.js"),
            )?.name;
          if (!modulePath) throw new Error("Expected the loaded R3F module");
          const { _roots } = (await import(
            modulePath
          )) as typeof import("@react-three/fiber");
          const canvas = document.querySelector<HTMLCanvasElement>(
            ".canvas-layer canvas",
          );
          const board = canvas && _roots.get(canvas)?.store.getState();
          if (!board) throw new Error("Expected the mounted board");
          const surface = window as unknown as Television;
          const { width, height } = canvas;
          const context = new OffscreenCanvas(width, height).getContext("2d", {
            willReadFrequently: true,
          });
          if (!context) throw new Error("Expected a canvas to read from");
          const paint = (cut: Cut | null) => {
            surface.polytourCut = cut;
            board.gl.render(board.scene, board.camera);
            surface.polytourCut = null;
            // On the blue of the page: the shadows on the table are see-through.
            context.fillStyle = "#5cc4f5";
            context.fillRect(0, 0, width, height);
            context.drawImage(canvas, 0, 0);
            return context.getImageData(0, 0, width, height).data;
          };
          const good = paint(null);
          const meshes = surface.polytourMeshes;
          const shares = cuts.map((cut) => {
            const picture = paint(cut);
            let count = 0;
            for (let at = 0; at < picture.length; at += 4)
              if (
                [0, 1, 2].some(
                  (channel) =>
                    Math.abs(good[at + channel] - picture[at + channel]) >
                    visible,
                )
              )
                count++;
            return (count * 400) / picture.length;
          });
          return { meshes, shares };
        },
        { cuts, visible: VISIBLE },
      );
    // Another thread puts the triangles in order, a moment after the board is there.
    const start: Cut = { at: 0, what: "no-test" };
    await expect
      .poll(async () => (await wrong([start])).shares[0], { timeout: 60_000 })
      .toBeLessThan(0.5);
    // Without a cut, two pictures are the same.
    const { meshes, shares } = await wrong([{ ...start, at: 1_000 }]);
    expect(meshes).toBeGreaterThan(60);
    expect(shares).toEqual([0]);
    for (const [what, limit] of [
      ["no-test", 0.5],
      ["no-writes", 0.5],
      ["lost", 0.2],
    ] as const) {
      const { shares } = await wrong(
        Array.from({ length: Math.ceil(meshes / 4) }, (_, cut) => ({
          at: cut * 4,
          what,
        })),
      );
      expect(Math.max(...shares), what).toBeLessThan(limit);
    }
  });
});
