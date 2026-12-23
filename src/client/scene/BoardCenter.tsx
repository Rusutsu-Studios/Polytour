import { useEffect, useMemo } from "react";
import { INNER_HALF, LAWN_HALF, LAWN_TOP, ROAD_TOP } from "./board-layout.js";
import { centerTexture, roadTexture } from "./board-textures.js";

/**
 * Everything inside the lots: the road the pawns walk on, then the middle of
 * the board where the dice land. It is printed flat, so nothing competes with
 * the lots, the pawns and the dice.
 */
export function BoardCenter() {
  const road = useMemo(roadTexture, []);
  const center = useMemo(centerTexture, []);
  useEffect(() => () => road.dispose(), [road]);
  useEffect(() => () => center.dispose(), [center]);
  return (
    <>
      <mesh
        position={[0, ROAD_TOP, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <planeGeometry args={[INNER_HALF * 2, INNER_HALF * 2]} />
        <meshStandardMaterial map={road} roughness={1} />
      </mesh>
      <mesh
        position={[0, LAWN_TOP, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <planeGeometry args={[LAWN_HALF * 2, LAWN_HALF * 2]} />
        <meshStandardMaterial map={center} roughness={1} />
      </mesh>
    </>
  );
}
