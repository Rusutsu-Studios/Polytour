import * as THREE from "three";
import { expect, it, vi } from "vitest";
import { bundleMaterial } from "./CashReserves.js";

it("finds all that it changes in the shader of three.js", () => {
  const { vertexShader, fragmentShader } = THREE.ShaderLib.toon;
  const shader = { vertexShader, fragmentShader };
  bundleMaterial(new THREE.Texture()).onBeforeCompile(
    shader as THREE.WebGLProgramParametersWithUniforms,
    vi.fn() as unknown as THREE.WebGLRenderer,
  );
  // The strap has its owner's colour, no picture of a note, and no shadow on it.
  expect(shader.vertexShader).toContain("if (uv.x < -0.5) vColor.rgb");
  expect(shader.fragmentShader).toContain("if (isNote) diffuseColor *= note;");
  expect(shader.fragmentShader).toContain("&& receiveShadow && isNote");
  expect(shader.fragmentShader).not.toMatch(/&& receiveShadow(?! && isNote)/);
});
