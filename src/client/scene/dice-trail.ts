import * as THREE from "three";
import { type DiceThrow, flightPoint } from "./dice-throw.js";

const POINTS = 18;
const WHITE = new THREE.Color("#ffffff");

/** The ribbon of colour a thrown die leaves behind it for an instant. */
export class DiceTrail {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly positions = new THREE.BufferAttribute(
    new Float32Array(POINTS * 2 * 3),
    3,
  );
  /** White, and as solid as the ribbon is there. */
  private readonly colors = new THREE.BufferAttribute(
    new Float32Array(POINTS * 2 * 4).fill(1),
    4,
  );
  private readonly here = new THREE.Vector3();
  private readonly behind = new THREE.Vector3();
  private readonly side = new THREE.Vector3();
  private readonly turned = new THREE.Vector3();

  constructor() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", this.positions);
    geometry.setAttribute("color", this.colors);
    const index: number[] = [];
    for (let point = 0; point < POINTS - 1; point++) {
      const corner = point * 2;
      index.push(corner, corner + 1, corner + 2);
      index.push(corner + 1, corner + 3, corner + 2);
    }
    geometry.setIndex(index);
    this.mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        // One flat ribbon: drawn once, not each side in turn.
        forceSinglePass: true,
        toneMapped: false,
      }),
    );
    // Its corners move on every frame: no box of theirs would stay true.
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.visible = false;
  }

  paint(color: string) {
    // Lighter than the die, which stays the thing to look at.
    this.mesh.material.color.set(color).lerp(WHITE, 0.42);
  }

  /** The ribbon behind a die that has flown a share `at` of its way. */
  draw(
    { height, trail, width, opacity }: DiceThrow,
    start: Readonly<THREE.Vector3>,
    rest: Readonly<THREE.Vector3>,
    at: number,
    /** Toward the camera, in the space the dice live in. */
    view: Readonly<THREE.Vector3>,
  ) {
    const { here, behind, side, turned, positions, colors } = this;
    // It thins out as the die slows down, and is gone before it lies still.
    const fade = Math.min(1, Math.max(0, (0.85 - at) / 0.35));
    this.mesh.visible = at > 0 && fade > 0;
    if (!this.mesh.visible) return;
    side.set(0, 0, 0);
    // Right after the throw it is only as long as the way flown: still a point.
    const reach = Math.min(trail, at);
    flightPoint(here, start, rest, height, at);
    for (let point = 0; point < POINTS; point++) {
      const share = point / (POINTS - 1);
      flightPoint(
        behind,
        start,
        rest,
        height,
        at - ((point + 1) / (POINTS - 1)) * reach,
      );
      // Flat to the eye. Where the die has not moved, the last side still holds.
      turned.subVectors(here, behind).cross(view);
      if (turned.lengthSq() > 1e-8) side.copy(turned).normalize();
      // One flat colour down to a point: seen through, red on grass turns brown.
      const half = width * (1 - share);
      const solid = opacity * fade * Math.min(1, (1 - share) * 4);
      for (const [corner, way] of SIDES) {
        const vertex = point * 2 + corner;
        positions.setXYZ(
          vertex,
          here.x + side.x * half * way,
          here.y + side.y * half * way,
          here.z + side.z * half * way,
        );
        colors.setW(vertex, solid);
      }
      here.copy(behind);
    }
    positions.needsUpdate = true;
    colors.needsUpdate = true;
  }

  hide() {
    this.mesh.visible = false;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
const SIDES = [
  [0, 1],
  [1, -1],
] as const;
