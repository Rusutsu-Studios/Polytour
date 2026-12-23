import * as THREE from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { bake, type Part } from "./bake.js";
import {
  BOARD_BOTTOM,
  BOARD_HALF,
  BOARD_TOP,
  INNER_HALF,
  LOT_WIDTH,
  LOTS_PER_SIDE,
  OPENING_HALF,
  OPENING_RADIUS,
  ROAD_TOP,
  TABLE_TOP,
} from "./board-layout.js";
import { OPENING_SHADE_SIZE, openingShadeTexture } from "./board-textures.js";
import { useDisposable } from "./use-disposable.js";

const BASE = "#a597ad";
const RIM = "#e9e3ed";
/** Pale ivory: warmer than the price strips, much paler than the beaches. */
const ROAD = "#fffaf2";
const ROAD_JOINT = "#ebdfc9";
/** The road's inner wall darkens toward the table. */
const ROAD_FOOT = "#cdc0a8";
/** Where the dark base of the board meets its light rim. */
const SEAM = 0.1;
/** Softens the edge of the opening. */
const BEVEL = 0.03;
/** Distance from the board center, on both axes, where the round corners start. */
const CORNER_START = OPENING_HALF - OPENING_RADIUS;

/**
 * A square ring standing on y = 0, with a round-cornered opening. A bevel also
 * rounds its foot, just below y = 0.
 */
function ring(outer: number, inner: number, height: number, bevel = 0) {
  const shape = new THREE.Shape();
  shape.moveTo(-outer, -outer);
  shape.lineTo(outer, -outer);
  shape.lineTo(outer, outer);
  shape.lineTo(-outer, outer);
  shape.closePath();
  const opening = new THREE.Path();
  const straight = inner - OPENING_RADIUS;
  const corners = [
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
  ] as const;
  for (const [corner, [x, y]] of corners.entries())
    opening.absarc(
      x * straight,
      y * straight,
      OPENING_RADIUS,
      (corner * Math.PI) / 2,
      ((corner + 1) * Math.PI) / 2,
      false,
    );
  opening.closePath();
  shape.holes.push(opening);
  const extruded = new THREE.ExtrudeGeometry(shape, {
    depth: height - bevel,
    curveSegments: 12,
    bevelEnabled: bevel > 0,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelThickness: bevel,
    bevelSegments: 3,
  });
  // Only the corners' short facets blend; the flat top keeps one clean tone.
  return toCreasedNormals(extruded, Math.PI / 15).rotateX(-Math.PI / 2);
}

/** Faint joints that cut the road into one slab per lot, so hops can be counted. */
function roadJoints(): Part[] {
  const joints: Part[] = [];
  for (let joint = 1; joint < LOTS_PER_SIDE; joint++) {
    const x = joint * LOT_WIDTH - INNER_HALF;
    // Joints near a corner run on to where the opening curves away.
    const curve = Math.max(0, Math.abs(x) - CORNER_START);
    const edge =
      CORNER_START + Math.sqrt((OPENING_RADIUS + BEVEL) ** 2 - curve ** 2);
    for (let side = 0; side < 4; side++)
      joints.push({
        geometry: new THREE.PlaneGeometry(0.03, INNER_HALF - edge)
          .rotateX(-Math.PI / 2)
          .translate(x, ROAD_TOP + 0.001, (INNER_HALF + edge) / 2),
        color: ROAD_JOINT,
        rotation: [0, (side * Math.PI) / 2, 0],
      });
  }
  return joints;
}

/**
 * The board as an open frame: a dark base under the light rim that carries the
 * lots, and inside them the road the pawns walk on. The middle is a real hole.
 */
export function frameGeometry() {
  // The base and the rim end under the road, whose slab forms the inner wall.
  const hidden = INNER_HALF - 0.1;
  return bake([
    {
      geometry: ring(BOARD_HALF + 0.08, hidden, SEAM - BOARD_BOTTOM),
      color: BASE,
      position: [0, BOARD_BOTTOM, 0],
    },
    {
      geometry: ring(BOARD_HALF + 0.04, hidden, BOARD_TOP - SEAM),
      color: RIM,
      position: [0, SEAM, 0],
    },
    {
      // The outer bevel runs under the lots, so the road meets them flat.
      geometry: ring(
        INNER_HALF + BEVEL,
        OPENING_HALF,
        ROAD_TOP - TABLE_TOP,
        BEVEL,
      ),
      color: ROAD,
      fade: ROAD_FOOT,
      position: [0, TABLE_TOP, 0],
    },
    ...roadJoints(),
  ]);
}

/** The board without its lots, and the shadows it lays on the table. */
export function BoardFrame({
  dimmed,
  onRendered,
}: {
  /** A choice on the board darkens the other lots, and the pale road with them. */
  dimmed: boolean;
  onRendered: () => void;
}) {
  const frame = useDisposable(frameGeometry);
  const shade = useDisposable(openingShadeTexture);
  return (
    <group>
      <mesh position={[0, BOARD_BOTTOM - 0.002, 0]} receiveShadow>
        <boxGeometry args={[200, 0.002, 200]} />
        <shadowMaterial opacity={0.13} />
      </mesh>
      <mesh
        position={[0, TABLE_TOP + 0.002, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <planeGeometry args={[OPENING_SHADE_SIZE, OPENING_SHADE_SIZE]} />
        <meshBasicMaterial
          map={shade}
          transparent
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh
        geometry={frame}
        receiveShadow
        castShadow
        onAfterRender={onRendered}
      >
        <meshStandardMaterial
          color={dimmed ? "#b5b7be" : "#ffffff"}
          vertexColors
          roughness={1}
        />
      </mesh>
    </group>
  );
}
