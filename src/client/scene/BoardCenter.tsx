import * as THREE from "three";
import {
  INNER_HALF,
  ROAD_TOP,
  TRAY_CORNER,
  TRAY_HALF,
  TRAY_RIM_HEIGHT,
  TRAY_RIM_WIDTH,
} from "./board-layout.js";
import { centerTexture } from "./board-textures.js";
import { useDisposable } from "./use-disposable.js";

function roundedSquare<T extends THREE.Path>(path: T, half: number): T {
  const corner = TRAY_CORNER - (TRAY_HALF - half);
  const straight = half - corner;
  path.moveTo(half, -straight);
  path.absarc(straight, straight, corner, 0, Math.PI / 2, false);
  path.absarc(-straight, straight, corner, Math.PI / 2, Math.PI, false);
  path.absarc(-straight, -straight, corner, Math.PI, Math.PI * 1.5, false);
  path.absarc(straight, -straight, corner, Math.PI * 1.5, Math.PI * 2, false);
  return path;
}

/** The tray's moulding: a rounded square frame with softened edges. */
function rimGeometry() {
  const bevel = 0.02;
  const frame = roundedSquare(new THREE.Shape(), TRAY_HALF);
  frame.holes.push(roundedSquare(new THREE.Path(), TRAY_HALF - TRAY_RIM_WIDTH));
  return new THREE.ExtrudeGeometry(frame, {
    depth: TRAY_RIM_HEIGHT - bevel,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 2,
    curveSegments: 8,
  }).rotateX(-Math.PI / 2);
}

/**
 * Everything inside the lots: the pale wooden road the pawns walk on, then a
 * felt tray where the dice land. All of it is printed flat but the tray's low
 * rim, so nothing competes with the lots, the pawns and the dice.
 */
export function BoardCenter() {
  const print = useDisposable(centerTexture);
  const rim = useDisposable(rimGeometry);
  return (
    <>
      <mesh
        position={[0, ROAD_TOP, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <planeGeometry args={[INNER_HALF * 2, INNER_HALF * 2]} />
        <meshStandardMaterial map={print} roughness={1} />
      </mesh>
      <mesh geometry={rim} position={[0, ROAD_TOP, 0]} receiveShadow>
        <meshStandardMaterial color="#f7efe0" roughness={0.8} />
      </mesh>
    </>
  );
}
