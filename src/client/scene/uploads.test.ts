import * as THREE from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sendBatch, sendEarly, sendFresh } from "./uploads.js";

const TELEVISION =
  "Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.270 Safari/537.36 WebAppManager";
const COMPUTER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/143.0.0.0";

/** A renderer that only tells what it was handed. */
function rendererOn(userAgent: string) {
  vi.stubGlobal("navigator", { userAgent });
  const sent: THREE.Texture[] = [];
  const initTexture = (texture: THREE.Texture) => sent.push(texture);
  return { sent, renderer: { initTexture } as unknown as THREE.WebGLRenderer };
}
afterEach(() => vi.unstubAllGlobals());

describe("what the card gets before the picture", () => {
  it("hands a new texture over once, on a television", () => {
    const { sent, renderer } = rendererOn(TELEVISION);
    const [kept, gone] = [new THREE.Texture(), new THREE.Texture()];
    sendEarly(kept);
    sendEarly(gone);
    gone.dispose();
    sendFresh(renderer);
    sendFresh(renderer);
    expect(sent).toEqual([kept]);
  });

  it("hands over all that a batch changed", () => {
    const { sent, renderer } = rendererOn(TELEVISION);
    const batch = new THREE.BatchedMesh(1, 24, 36);
    batch.sortObjects = false;
    const place = batch.addInstance(batch.addGeometry(new THREE.BoxGeometry()));
    batch.setColorAt(place, new THREE.Color("red"));
    const send = () =>
      sendBatch(renderer, batch, new THREE.Scene(), new THREE.Camera());
    batch.visible = false;
    send();
    expect(sent).toEqual([]);
    batch.visible = true;
    send();
    // Its places, its colours, and the list of what it paints.
    expect(new Set(sent).size).toBe(3);
  });

  it("leaves the others to three.js", () => {
    const { sent, renderer } = rendererOn(COMPUTER);
    sendEarly(new THREE.Texture());
    sendFresh(renderer);
    sendBatch(
      renderer,
      new THREE.BatchedMesh(1, 24, 36),
      new THREE.Scene(),
      new THREE.Camera(),
    );
    expect(sent).toEqual([]);
  });
});
