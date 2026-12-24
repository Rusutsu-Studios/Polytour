import * as THREE from "three";
import { reflections } from "../pawns/gloss.js";
import { REFLECTIONS, SEEN } from "../pawns/lacquer.js";
import { CALM, METAL_SHARES, metalColor } from "./paint.js";

// The finish of the buildings: painted wood under a soft light, in the pictures that
// give the players' pieces their gloss. The light on a wall is theirs too, so a pawn
// and the house behind it belong to one set. `picture.ts` draws the same finish.

const at = (name: (typeof REFLECTIONS)[number]) =>
  REFLECTIONS.indexOf(name).toFixed(1);

const vertexShader = /* glsl */ `
#include <batching_pars_vertex>
attribute vec3 look;
uniform vec3 gold;
uniform vec3 copper;
varying vec3 vPaint;
varying vec3 vFacing;
varying float vGloss;
varying float vMetal;
void main() {
  #include <batching_vertex>
  #include <beginnormal_vertex>
  #include <defaultnormal_vertex>
  #include <begin_vertex>
  #include <project_vertex>
  // The owner's colour, then 0 for copper or 1 for gold.
  vec4 owner = getBatchingColor(getIndirectIndex(gl_DrawID));
  vPaint = color * mix(vec3(1.0), owner.rgb, look.x) * mix(vec3(1.0), mix(copper, gold, owner.a), look.y);
  vMetal = look.y * (${at("copper")} - owner.a);
  vGloss = look.z;
  vFacing = transformedNormal;
}`;
const fragmentShader = /* glsl */ `
${SEEN}
varying vec3 vPaint;
varying float vGloss;
varying float vMetal;
void main() {
  vec3 light = seen(${at("paint")});
  vec3 painted = vPaint * light + seen(${at("shine")}) * vGloss / (1.0 + ${CALM.toFixed(1)} * length(fwidth(vFacing)));
  vec3 metal = vPaint * (seen(vMetal) * ${METAL_SHARES.mirror} + light * ${METAL_SHARES.paint});
  gl_FragColor = vec4(mix(painted, metal, step(0.5, vMetal)), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

let material: THREE.ShaderMaterial | undefined;

/** Every board shares this one, kept for good. It only draws a coloured BatchedMesh. */
export function satin() {
  material ??= new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    vertexColors: true,
    uniforms: {
      reflections: { value: reflections() },
      gold: { value: metalColor("gold") },
      copper: { value: metalColor("copper") },
    },
  });
  return material;
}
