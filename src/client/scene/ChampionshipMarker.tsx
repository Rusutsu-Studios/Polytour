import { useFrame } from "@react-three/fiber";
import { type Ref, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { PublicState } from "../../shared/engine/index.js";
import {
  LOT_DEPTH,
  LOT_TOP,
  LOT_WIDTH,
  tileCenter,
  tileRotation,
} from "./board-layout.js";
import { championshipTexture } from "./board-textures.js";
import { outlineGeometry } from "./outline.js";
import { useDisposable } from "./use-disposable.js";

/** The badge keeps the texture's proportions, so its number never stretches. */
export const CHAMPIONSHIP_BADGE = { width: 1.12, height: 0.67 } as const;

/** Where the badge floats: over the roofs, and over a shield when there is one. */
export function championshipBadgeY(state: PublicState | null, tile: number) {
  const shielded = state?.properties.some(
    (property) => property.tile === tile && property.shielded,
  );
  return LOT_TOP + (shielded ? 1.55 : 1.2);
}

/**
 * The host city: a gold lot, two searchlights and a floating cup with the
 * multiplier it puts on the rent. Every graphics level keeps it, because it
 * tells players what stopping there costs.
 */
export default function ChampionshipMarker({
  state,
  animated,
  markerRef,
}: {
  state: PublicState | null;
  animated: boolean;
  /** The Director hides it while the championship travels to another city. */
  markerRef: Ref<THREE.Group>;
}) {
  const host = state?.championshipHost ?? null;
  const multiplier = host?.multiplier ?? null;
  const frame = useDisposable(() =>
    outlineGeometry(LOT_WIDTH - 0.02, LOT_DEPTH - 0.02, 0.075),
  );
  const badge = useMemo(
    () => (multiplier === null ? null : championshipTexture(multiplier)),
    [multiplier],
  );
  useEffect(() => () => badge?.dispose(), [badge]);
  const floating = useRef<THREE.Sprite>(null);
  const glow = useRef<THREE.MeshBasicMaterial>(null);
  const tile = host?.tile ?? 0;
  const badgeY = championshipBadgeY(state, tile);
  useFrame(({ clock }) => {
    const time = animated ? clock.elapsedTime : 0;
    if (floating.current)
      floating.current.position.y = badgeY + Math.sin(time * 1.7) * 0.035;
    if (glow.current) glow.current.opacity = 0.3 + Math.sin(time * 1.7) * 0.08;
  });
  if (!host || !badge) return null;
  const [x, z] = tileCenter(host.tile);
  const rotation = tileRotation(host.tile);
  return (
    <group ref={markerRef}>
      <group position={[x, 0, z]}>
        <mesh
          position={[0, LOT_TOP + 0.0025, 0]}
          rotation={[-Math.PI / 2, 0, rotation]}
          renderOrder={1}
        >
          <planeGeometry args={[LOT_WIDTH, LOT_DEPTH]} />
          <meshBasicMaterial
            ref={glow}
            color="#ffc21a"
            transparent
            opacity={0.3}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
        <mesh
          geometry={frame}
          position={[0, LOT_TOP + 0.0035, 0]}
          rotation={[-Math.PI / 2, 0, rotation]}
          renderOrder={1}
        >
          <meshBasicMaterial color="#f2a900" toneMapped={false} />
        </mesh>
        <Searchlights />
        <sprite
          ref={floating}
          position={[0, badgeY, 0]}
          scale={[CHAMPIONSHIP_BADGE.width, CHAMPIONSHIP_BADGE.height, 1]}
          renderOrder={5}
        >
          <spriteMaterial
            map={badge}
            transparent
            depthTest={false}
            toneMapped={false}
          />
        </sprite>
      </group>
    </group>
  );
}

/** Two crossed gold beams behind the badge. */
function Searchlights() {
  return [-1, 1].map((side) => (
    <mesh
      key={side}
      position={[side * 0.19, 1.05, 0]}
      rotation={[0, Math.PI / 4, side * -0.32]}
      renderOrder={3}
    >
      <cylinderGeometry args={[0.24, 0.03, 2.1, 14, 1, true]} />
      <meshBasicMaterial
        color="#ffdc6b"
        transparent
        opacity={0.3}
        depthWrite={false}
        side={THREE.DoubleSide}
        toneMapped={false}
      />
    </mesh>
  ));
}
