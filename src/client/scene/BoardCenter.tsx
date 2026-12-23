import { useEffect, useMemo } from "react";
import type { BoardRule } from "../../shared/board/index.js";
import { INNER_HALF, MAP_HALF, MAP_TOP, ROAD_TOP } from "./board-layout.js";
import { centerTexture, roadTexture } from "./board-textures.js";

/**
 * Everything inside the lots: the path the pawns walk on, then the travel
 * map where the dice land. It is printed flat, so nothing competes with the
 * lots, the pawns and the dice.
 */
export function BoardCenter({ boardRule }: { boardRule: BoardRule }) {
  const road = useMemo(roadTexture, []);
  const center = useMemo(() => centerTexture(boardRule), [boardRule]);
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
        position={[0, MAP_TOP, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <planeGeometry args={[MAP_HALF * 2, MAP_HALF * 2]} />
        <meshStandardMaterial map={center} roughness={1} />
      </mesh>
    </>
  );
}
