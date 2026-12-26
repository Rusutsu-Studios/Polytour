import { useFrame } from "@react-three/fiber";
import { type Ref, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { BOARD_SIZE } from "../../shared/board/index.js";
import {
  getProperty,
  type PublicState,
  shieldActive,
} from "../../shared/engine/index.js";
import { type AmbientLife, lifeTime } from "./ambient.js";
import { bake } from "./bake.js";
import {
  clearSide,
  isCorner,
  LOT_DEPTH,
  LOT_TOP,
  screenTop,
  tilePoint,
  touchesSideCorner,
  type Vec3,
} from "./board-layout.js";
import { championshipTagTexture } from "./board-textures.js";
import { goldMatcap, haloTexture, trophyGeometry } from "./Landmarks.js";
import { standing } from "./layers.js";
import { SPINS } from "./painter.js";
import { SHADES } from "./toon.js";
import { useDisposable } from "./use-disposable.js";

const CUP_SCALE = 1.75;
/** The cup's foot stands this far above the lot, over the roofs of a hotel. */
const POLE = 1;
/** A shield floating in front of the pole needs a taller one. */
const SHIELD_POLE = 1.28;
/** Right beside a corner that can be at the top, just under the toolbar. */
const CORNER_POLE = 0.86;
/** Beside a side corner the cup stays below the rents behind it. */
const LOW_POLE = 0.62;
/** Half the width of a garland, where its masts stand. */
export const BUNTING_HALF = 0.46;

export function championshipPole(state: PublicState | null, tile: number) {
  if (touchesSideCorner(tile)) return LOW_POLE;
  // On a mast at the end of the garland, the cup stands clear of the shield.
  if (clearSide(tile) !== 0)
    return screenTop(tile) < 0 && (tile % 8 === 1 || tile % 8 === 7)
      ? CORNER_POLE
      : POLE;
  const property = state && getProperty(state, tile);
  return property && shieldActive(state, property) ? SHIELD_POLE : POLE;
}

/**
 * Where the pole stands, behind the buildings: the middle of the garland, or
 * its mast away from a corner.
 */
export function championshipSpot(tile: number) {
  return tilePoint(
    tile,
    clearSide(tile) * BUNTING_HALF,
    screenTop(tile) * (LOT_DEPTH / 2 - 0.05),
  );
}

/** Its highest point as it turns on its pole, handles included. */
const CUP_TOP = 0.5;

/** The top of the cup over every space that can host it. */
export const CUP_PEAKS: readonly Vec3[] = Array.from(
  { length: BOARD_SIZE },
  (_, tile) => tile,
)
  .filter((tile) => !isCorner(tile))
  .map((tile) => {
    const [x, z] = championshipSpot(tile);
    return [x, LOT_TOP + championshipPole(null, tile) + CUP_TOP, z];
  });

export function cupGeometry() {
  return bake([
    {
      geometry: new THREE.CylinderGeometry(0.1, 0.075, 0.035, 20),
      color: "#ffffff",
      position: [0, -0.018, 0],
    },
    { geometry: trophyGeometry(CUP_SCALE), color: "#ffffff" },
  ]);
}

/** The gold cup in its soft light, and the tag with what it does to the rent. */
export function ChampionshipCup({
  multiplier,
  life,
}: {
  /** Null while the cup travels: its tag waits for the new host. */
  multiplier: number | null;
  life: AmbientLife;
}) {
  const geometry = useDisposable(cupGeometry);
  const gold = useDisposable(goldMatcap);
  const halo = useDisposable(haloTexture);
  const tag = useMemo(
    () => (multiplier === null ? null : championshipTagTexture(multiplier)),
    [multiplier],
  );
  useEffect(() => () => tag?.dispose(), [tag]);
  const cup = useRef<THREE.Mesh>(null);
  const light = useRef<THREE.SpriteMaterial>(null);
  useFrame(() => {
    const time = lifeTime(life);
    if (cup.current) cup.current.rotation.y = 0.55 + time * 0.7;
    if (light.current)
      light.current.opacity = 0.8 + Math.sin(time * 1.7) * 0.12;
  });
  return (
    <>
      <sprite position={[0, 0.2, 0]} scale={[1.2, 1.2, 1]} renderOrder={3}>
        <spriteMaterial
          ref={light}
          map={halo}
          color="#fff3c4"
          transparent
          opacity={0.8}
          depthWrite={false}
          toneMapped={false}
        />
      </sprite>
      <mesh ref={cup} geometry={geometry} castShadow userData={SPINS}>
        <meshMatcapMaterial matcap={gold} side={THREE.DoubleSide} />
      </mesh>
      {tag && (
        <sprite position={[0, -0.2, 0]} scale={[0.64, 0.32, 1]} renderOrder={5}>
          <spriteMaterial
            map={tag}
            transparent
            depthTest={false}
            toneMapped={false}
          />
        </sprite>
      )}
    </>
  );
}

/**
 * The host city: the stadium's gold cup on a pole in the middle of the garland,
 * with a small tag for the rent multiplier. The ground, the owner's colour and
 * the rent of the lot stay as they are, and nothing outlines it, so it never
 * looks like a selected space. Every graphics level keeps it, because it tells
 * players what stopping there costs.
 */
export default function ChampionshipMarker({
  state,
  life,
  markerRef,
}: {
  state: PublicState | null;
  life: AmbientLife;
  /** The Director hides it while the championship travels to another city. */
  markerRef: Ref<THREE.Group>;
}) {
  const host = state?.championshipHost ?? null;
  if (!host) return null;
  const [x, z] = championshipSpot(host.tile);
  const pole = championshipPole(state, host.tile);
  return (
    <group ref={markerRef}>
      <mesh
        position={[x, LOT_TOP + pole / 2, z]}
        renderOrder={standing("pole")}
      >
        <cylinderGeometry args={[0.017, 0.02, pole, 8]} />
        <meshToonMaterial gradientMap={SHADES} color="#d99a1e" />
      </mesh>
      <group name="championship-cup" position={[x, LOT_TOP + pole, z]}>
        <ChampionshipCup multiplier={host.multiplier} life={life} />
      </group>
    </group>
  );
}
