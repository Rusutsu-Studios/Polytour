import type * as THREE from "three";

/**
 * One model in two vertex-coloured halves that share every instance matrix:
 * a body in its own colours, and a trim (roof, awning, flag) whose light
 * shades are multiplied by the owner's colour.
 */
export type Model = {
  readonly body: THREE.BufferGeometry;
  readonly trim: THREE.BufferGeometry;
};
