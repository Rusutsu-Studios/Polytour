import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { ShadowDepth } from "./shadow-depth.js";

const box = () => new THREE.BoxGeometry();
const paint = () => new THREE.MeshToonMaterial();

function board() {
  const plain = new THREE.Mesh(box(), paint());
  const instanced = new THREE.InstancedMesh(box(), paint(), 2);
  const coloured = new THREE.InstancedMesh(box(), paint(), 2);
  coloured.setColorAt(0, new THREE.Color("#d9473a"));
  const batched = new THREE.BatchedMesh(1, 24, 36, paint());
  const still = new THREE.Mesh(box(), paint());
  const casters = { plain, instanced, coloured, batched };
  const scene = new THREE.Scene();
  for (const mesh of Object.values(casters)) {
    mesh.castShadow = true;
    // Pieces stand in groups of their own on the board.
    scene.add(new THREE.Group().add(mesh));
  }
  scene.add(still);
  return { scene, casters, still };
}

describe("the materials of the shadows", () => {
  it("gives every kind of mesh that casts a shadow a material of its own", () => {
    const shadows = new ShadowDepth();
    const { scene, casters, still } = board();
    shadows.give(scene);
    for (const kind of ["plain", "instanced", "coloured", "batched"] as const)
      expect(casters[kind].customDepthMaterial, kind).toBe(shadows[kind]);
    expect(
      new Set(Object.values(casters).map((mesh) => mesh.customDepthMaterial))
        .size,
    ).toBe(4);
    expect(still.customDepthMaterial).toBeUndefined();
  });

  it("follows instances that get their colours later", () => {
    const shadows = new ShadowDepth();
    const { scene, casters } = board();
    shadows.give(scene);
    casters.instanced.setColorAt(0, new THREE.Color("#ffcf59"));
    shadows.give(scene);
    expect(casters.instanced.customDepthMaterial).toBe(shadows.coloured);
  });

  it("paints the depth alone, and is released with its board", () => {
    const shadows = new ShadowDepth();
    const materials = [
      shadows.plain,
      shadows.instanced,
      shadows.coloured,
      shadows.batched,
    ];
    const released = vi.fn();
    for (const material of materials) {
      expect(material).toBeInstanceOf(THREE.MeshDepthMaterial);
      expect(material.colorWrite).toBe(false);
      material.addEventListener("dispose", released);
    }
    shadows.dispose();
    expect(released).toHaveBeenCalledTimes(4);
  });
});
