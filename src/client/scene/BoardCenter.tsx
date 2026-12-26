import { useCallback, useEffect, useMemo } from "react";
import type * as THREE from "three";
import type { BoardRule } from "../../shared/board/index.js";
import type { BoardCenter as Center } from "../board-center.js";
import { onTelevision } from "../display.js";
import { LAWN_HALF, LAWN_TOP } from "./board-layout.js";
import { lawnTexture } from "./board-textures.js";
import { centerPrint, type FlatCenter } from "./center-prints.js";
import { gardenTexture } from "./garden-print.js";
import { laid, PAINT, PRINT } from "./layers.js";

type Props = { boardRule: BoardRule };

/** Grass in the light of the scene: the park under the 3D town, or the garden. */
function Grass({ print }: { print: () => THREE.Texture }) {
  const lawn = useMemo(print, [print]);
  useEffect(() => () => lawn.dispose(), [lawn]);
  return (
    <mesh
      position={[0, LAWN_TOP, 0]}
      rotation={[-Math.PI / 2, 0, 0]}
      receiveShadow
      renderOrder={PAINT.middle}
    >
      <planeGeometry args={[LAWN_HALF * 2, LAWN_HALF * 2]} />
      <meshStandardMaterial map={lawn} roughness={1} />
    </mesh>
  );
}

/** One flat print, unlit like the lots so its inks keep their exact tone. */
function FlatPrint({
  center,
  boardRule,
  shadows,
}: Props & { center: FlatCenter; shadows: boolean }) {
  const print = useMemo(
    () => centerPrint(center, boardRule),
    [center, boardRule],
  );
  useEffect(() => () => print.dispose(), [print]);
  return (
    <>
      <mesh
        position={[0, LAWN_TOP, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        renderOrder={PAINT.middle}
      >
        <planeGeometry args={[LAWN_HALF * 2, LAWN_HALF * 2]} />
        <meshBasicMaterial map={print} toneMapped={false} />
      </mesh>
      {/* An unlit print shows no shadow; this clear layer above it carries the
          ones of the pawns and the dice. */}
      {shadows && (
        <mesh
          position={[0, LAWN_TOP + 0.002, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          receiveShadow
          renderOrder={onTelevision() ? PAINT.middleShadows : 0}
        >
          <planeGeometry args={[LAWN_HALF * 2, LAWN_HALF * 2]} />
          <shadowMaterial
            color="#1d2f36"
            opacity={0.16}
            {...PRINT}
            {...laid()}
          />
        </mesh>
      )}
    </>
  );
}

/** What is printed inside the lots, where the dice land. */
export function BoardCenter({
  center,
  boardRule,
  shadows,
}: Props & {
  center: Center;
  /** Whether the light casts any shadow on it. */
  shadows: boolean;
}) {
  const park = useCallback(() => lawnTexture(boardRule), [boardRule]);
  if (center === "town") return <Grass print={park} />;
  if (center === "garden") return <Grass print={gardenTexture} />;
  return <FlatPrint center={center} boardRule={boardRule} shadows={shadows} />;
}
