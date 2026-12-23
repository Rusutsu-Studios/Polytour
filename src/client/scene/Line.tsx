import type { ThreeElements } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { landmarkLine, SETBACK } from "./ink.js";
import { INK } from "./models.js";

type Shader = { vertexShader: string };

/**
 * Pushes a line back in the camera's own frame: a depth offset set through the
 * renderer has another size on every graphics card.
 */
export function setBack(shader: Shader) {
  shader.vertexShader = shader.vertexShader.replace(
    "#include <project_vertex>",
    `#include <project_vertex>
gl_Position = projectionMatrix * ( mvPosition - vec4( 0.0, 0.0, ${SETBACK}, 0.0 ) );`,
  );
}

/** Flat ink on the far faces of a line's shape. It never casts a shadow. */
export function LineMaterial(props: ThreeElements["meshBasicMaterial"]) {
  return (
    <meshBasicMaterial
      color={INK}
      side={THREE.BackSide}
      toneMapped={false}
      onBeforeCompile={setBack}
      {...props}
    />
  );
}

/** The line around one landmark, made of one mesh or two. */
export function Line({
  around,
  and,
}: {
  around: THREE.BufferGeometry;
  /** The part of it that has a material of its own. */
  and?: THREE.BufferGeometry;
}) {
  const line = useMemo(
    () => (and ? landmarkLine(around, and) : landmarkLine(around)),
    [around, and],
  );
  useEffect(() => () => line.dispose(), [line]);
  return (
    <mesh geometry={line}>
      <LineMaterial />
    </mesh>
  );
}
