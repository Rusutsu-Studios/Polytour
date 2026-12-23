import { useEffect, useMemo } from "react";
import { INNER_HALF, SHEET_TOP } from "./board-layout.js";
import { sheetTexture } from "./board-textures.js";

/**
 * Everything inside the lots is one printed sheet: the path the pawns walk on
 * and the framed middle where the dice land. It is flat, so nothing competes
 * with the lots, the pawns and the dice.
 */
export function BoardCenter() {
  const sheet = useMemo(sheetTexture, []);
  useEffect(() => () => sheet.dispose(), [sheet]);
  return (
    <>
      {/* Unlit like the lots, so the paper keeps its exact printed tone. */}
      <mesh position={[0, SHEET_TOP, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[INNER_HALF * 2, INNER_HALF * 2]} />
        <meshBasicMaterial map={sheet} toneMapped={false} />
      </mesh>
      {/* An unlit sheet shows no shadow; this clear layer above it does. */}
      <mesh
        position={[0, SHEET_TOP + 0.002, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <planeGeometry args={[INNER_HALF * 2, INNER_HALF * 2]} />
        <shadowMaterial color="#4a2f10" opacity={0.16} />
      </mesh>
    </>
  );
}
