import * as THREE from "three";
import { onTelevision } from "../display.js";

// three.js hands a texture to the graphics card when a mesh first needs it, so in the
// middle of a picture. On a television, whatever asks something else of the card there can
// make it put the picture down before its end, which costs it the depth of what it has
// painted (see layers.ts). What is known before the picture is handed over before it.

/** Pictures that no card has yet. */
const fresh = new Set<THREE.Texture>();

/** Has a new picture handed over with the next frame, on a television. */
export function sendEarly(texture: THREE.Texture) {
  if (!onTelevision()) return;
  fresh.add(texture);
  texture.addEventListener("dispose", () => fresh.delete(texture));
}

/** Called before every frame: hands over the pictures made since the last one. */
export function sendFresh(renderer: THREE.WebGLRenderer) {
  for (const texture of fresh) renderer.initTexture(texture);
  fresh.clear();
}

/** Hands over at once what changed in a batch, which keeps all of it in textures. */
export function sendBatch(
  renderer: THREE.WebGLRenderer,
  batch: THREE.BatchedMesh,
  scene: THREE.Scene,
  camera: THREE.Camera,
) {
  if (!onTelevision() || !batch.visible || Array.isArray(batch.material))
    return;
  // It only lists what it paints when it is about to paint it.
  const { geometry, material } = batch;
  batch.onBeforeRender(
    renderer,
    scene,
    camera,
    geometry,
    material,
    null as never,
  );
  for (const held of Object.values(batch))
    if (held instanceof THREE.Texture) renderer.initTexture(held);
}
