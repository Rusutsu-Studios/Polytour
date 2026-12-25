import { expect, type Page } from "@playwright/test";
import { countFrames } from "./frames.js";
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
type Television = Window & { polytourCard: Card };

function interruptedCard(page: Page) {
  return page.addInitScript(() => {
    const surface = window as unknown as Television;
    surface.polytourCard = "good";
    const GL = WebGL2RenderingContext.prototype;
    const { drawArrays: paint, useProgram: choose, enable, disable } = GL;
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
        call.apply(this, args);
      };
    };
    for (const name of [
      "drawArrays",
      "drawElements",
      "drawArraysInstanced",
      "drawElementsInstanced",
    ])
      interrupted(GL, name);
    const { clear } = GL;
    const getExtension = GL.getExtension as (name: string) => object | null;
    GL.clear = function (mask) {
      tellTheCard(this);
      clear.call(this, mask);
      if (surface.polytourCard === "no-test" && onScreen(this))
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
