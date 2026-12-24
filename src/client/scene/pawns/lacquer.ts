import * as THREE from "three";
import type { Metal } from "./paint.js";

// The gloss of the pieces, without an environment map: `reflections.png` holds what
// lacquer and metal look like at every angle to the board's camera, in the board's
// own light. The camera is orthographic and never turns, only the board under it
// does, so an angle on screen is all a reflection depends on.

/**
 * The four pictures side by side in `reflections.png`: the light a paint sends
 * back, the shine of the lacquer over it, then each metal.
 */
export const REFLECTIONS = ["paint", "shine", "gold", "copper"] as const;
/** The brightest light the picture can hold, and the curve it is stored along. */
export const BRIGHTEST = 4;
export const CURVE = 2.2;
/** Share of a picture its round takes: a margin keeps the neighbours out. */
export const ROUND = 0.94;

const vertexShader = /* glsl */ `
attribute float metal;
varying vec3 vPaint;
varying float vMetal;
varying vec3 vFacing;
void main() {
  vPaint = color;
  vMetal = metal;
  vFacing = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
/** `seen(at)`: what one of the four pictures shows where a surface faces. */
export const SEEN = /* glsl */ `
uniform sampler2D reflections;
varying vec3 vFacing;
vec3 seen(float at) {
  vec2 facing = 0.5 + normalize(vFacing).xy * ${(ROUND / 2).toFixed(3)};
  vec2 place = vec2((at + facing.x) / ${REFLECTIONS.length.toFixed(1)}, facing.y);
  return ${BRIGHTEST.toFixed(1)} * pow(texture2D(reflections, place).rgb, vec3(${CURVE.toFixed(1)}));
}`;
const fragmentShader = /* glsl */ `
${SEEN}
uniform float metalAt;
uniform float opacity;
varying vec3 vPaint;
varying float vMetal;
void main() {
  vec3 lacquer = vPaint * seen(0.0) + seen(1.0);
  gl_FragColor = vec4(mix(lacquer, vPaint * seen(metalAt), step(0.5, vMetal)), opacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** `reflections.png` as the texture every piece shares. */
export function reflectionsTexture(
  image: ConstructorParameters<typeof THREE.Texture>[0],
) {
  const texture = new THREE.Texture(image);
  texture.colorSpace = THREE.NoColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** Marked transparent even when solid: see the drawing order in Pawn.tsx. */
export function lacquer(reflections: THREE.Texture, metal: Metal, opacity = 1) {
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    vertexColors: true,
    transparent: true,
    opacity,
    depthWrite: opacity === 1,
    uniforms: {
      reflections: { value: reflections },
      metalAt: { value: REFLECTIONS.indexOf(metal) },
      opacity: { value: opacity },
    },
  });
}
