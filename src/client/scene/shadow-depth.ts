import * as THREE from "three";

// three.js paints every shadow with one material of its own. It looks the program of
// that material up again each time another kind of mesh comes, a plain one after an
// instanced one: ten times and more in every picture. It also paints a colour in the
// shadow map, while the shadows are read from its depth alone. A material for each
// kind, without colour, spares both, and the shadows stay the same.
//
// three.js copies the side, the picture and the like of the mesh on these too, but the
// program stays the one of the first mesh. So a mesh with holes in its shadow (alphaTest,
// alphaToCoverage), a displacement map or clipping planes needs a material of its own.
// None has any today. Look at `getDepthMaterial` in its WebGLShadowMap.js again when
// three.js is upgraded.

function depthOnly() {
  const material = new THREE.MeshDepthMaterial();
  material.colorWrite = false;
  return material;
}

/**
 * The materials that paint the shadows of one board. Each board makes and releases its
 * own: a shared one would keep the renderer of every board that was closed.
 */
export class ShadowDepth {
  readonly plain = depthOnly();
  readonly instanced = depthOnly();
  /** Instances with a colour each: three.js draws them with another program. */
  readonly coloured = depthOnly();
  readonly batched = depthOnly();

  /** The one for this mesh, as it is now: an instanced one can get its colours later. */
  of(mesh: THREE.Mesh) {
    if (mesh instanceof THREE.BatchedMesh) return this.batched;
    if (!(mesh instanceof THREE.InstancedMesh)) return this.plain;
    return mesh.instanceColor ? this.coloured : this.instanced;
  }

  /**
   * Gives its material to everything that casts a shadow. A mesh that comes after it
   * keeps the one of three.js until the next call: the same shadow, only slower.
   */
  give(scene: THREE.Object3D) {
    scene.traverse((object) => {
      if (object instanceof THREE.Mesh && object.castShadow)
        object.customDepthMaterial = this.of(object);
    });
  }

  dispose() {
    for (const material of [
      this.plain,
      this.instanced,
      this.coloured,
      this.batched,
    ])
      material.dispose();
  }
}
