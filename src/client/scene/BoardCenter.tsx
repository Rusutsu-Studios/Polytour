import { useEffect, useMemo } from "react";
import type { BoardRule } from "../../shared/board/index.js";
import type { BoardCenter as Center } from "../board-center.js";
import { INNER_HALF, LAWN_HALF, LAWN_TOP, ROAD_TOP } from "./board-layout.js";
import { lawnTexture, roadTexture } from "./board-textures.js";
import { centerPrint, type FlatCenter } from "./center-prints.js";
import { useDisposable } from "./use-disposable.js";

type Props = { boardRule: BoardRule };

/** The asphalt road and the park the 3D town stands on. */
function TownGround({ boardRule }: Props) {
  const lawn = useMemo(() => lawnTexture(boardRule), [boardRule]);
  const road = useDisposable(roadTexture);
  useEffect(() => () => lawn.dispose(), [lawn]);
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
        <meshStandardMaterial map={lawn} roughness={1} />
      </mesh>
    </>
  );
}

/** One flat print, unlit like the lots so its inks keep their exact tone. */
function FlatPrint({ center, boardRule }: Props & { center: FlatCenter }) {
  const print = useMemo(
    () => centerPrint(center, boardRule),
    [center, boardRule],
  );
  useEffect(() => () => print.dispose(), [print]);
  return (
    <>
      <mesh position={[0, ROAD_TOP, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[INNER_HALF * 2, INNER_HALF * 2]} />
        <meshBasicMaterial map={print} toneMapped={false} />
      </mesh>
      {/* An unlit print shows no shadow; this clear layer above it carries the
          ones of the pawns and the dice. */}
      <mesh
        position={[0, ROAD_TOP + 0.002, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <planeGeometry args={[INNER_HALF * 2, INNER_HALF * 2]} />
        <shadowMaterial color="#1d2f36" opacity={0.16} />
      </mesh>
    </>
  );
}

/** Everything printed inside the lots: the path of the pawns and the middle. */
export function BoardCenter({ center, boardRule }: Props & { center: Center }) {
  return center === "town" ? (
    <TownGround boardRule={boardRule} />
  ) : (
    <FlatPrint center={center} boardRule={boardRule} />
  );
}
