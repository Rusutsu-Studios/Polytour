import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type * as THREE from "three";
import { buildingBandZ, LOT_TOP, tilePoint } from "./board-layout.js";
import { SHADES } from "./toon.js";

/** The pin on a clicked space, in the chooser's colour. */
export default function PickPin({
  tile,
  owned,
  color,
  watched,
  still,
}: {
  tile: number;
  /** A flag, a building or a bungalow stands on the lot. */
  owned: boolean;
  color: string;
  /** Someone else is choosing: their pin stands out over their own roofs. */
  watched: boolean;
  still: boolean;
}) {
  const pin = useRef<THREE.Group>(null);
  // `PickHighlights` keeps the frames coming while a choice is open.
  useFrame(({ clock }) => {
    if (!pin.current) return;
    const time = clock.elapsedTime;
    pin.current.position.y = still ? 0 : Math.sin(time * 3) * 0.06;
    pin.current.rotation.y = still ? 0 : time * 1.4;
  });
  // An empty lot takes it above its name and its price. On an owned one it stands
  // in the middle: it would sink into what is built there.
  const [x, z] = tilePoint(tile, 0, owned ? 0 : buildingBandZ(tile) * 0.75);
  return (
    <group position={[x, LOT_TOP, z]} scale={watched ? 1.75 : 1}>
      {watched && (
        <mesh
          position={[0, 0.0032, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          renderOrder={1}
        >
          <circleGeometry args={[0.36, 36]} />
          <meshBasicMaterial
            color={color}
            transparent
            opacity={0.5}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      )}
      <group ref={pin}>
        {/* Its point touches the lot, so it never seems to mark the next one. */}
        <group position={[0, 0.42, 0]}>
          <mesh position={[0, -0.17, 0]} rotation={[Math.PI, 0, 0]} castShadow>
            <coneGeometry args={[0.105, 0.32, 16]} />
            <meshToonMaterial gradientMap={SHADES} color={color} />
          </mesh>
          <mesh castShadow>
            <sphereGeometry args={[0.15, 18, 14]} />
            <meshToonMaterial gradientMap={SHADES} color={color} />
          </mesh>
          <mesh>
            <torusGeometry args={[0.152, 0.026, 8, 24]} />
            <meshToonMaterial gradientMap={SHADES} color="#fffaf0" />
          </mesh>
        </group>
      </group>
    </group>
  );
}
