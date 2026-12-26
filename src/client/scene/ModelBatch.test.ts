import * as THREE from "three";
import { expect, it, vi } from "vitest";
import { modelMaterial, wholeModel } from "./ModelBatch.js";

it("finds all that it changes in the shader of three.js", () => {
  const { vertexShader, fragmentShader } = THREE.ShaderLib.toon;
  const shader = { vertexShader, fragmentShader };
  modelMaterial().onBeforeCompile(
    shader as THREE.WebGLProgramParametersWithUniforms,
    vi.fn() as unknown as THREE.WebGLRenderer,
  );
  expect(shader.vertexShader).toContain("attribute vec3 trimColor;");
  expect(shader.vertexShader).toContain(
    "vColor.rgb *= isTrim > 0.5 ? trimColor : instanceColor;",
  );
});

it("puts both halves of a model in one mesh, told apart by a mark", () => {
  const half = (corners: number) =>
    new THREE.BufferGeometry().setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array(corners * 3), 3),
    );
  const whole = wholeModel({ body: half(3), trim: half(6) }, 5);
  expect([...whole.getAttribute("isTrim").array]).toEqual([
    0, 0, 0, 1, 1, 1, 1, 1, 1,
  ]);
  // One colour for the trim of each instance.
  expect(whole.getAttribute("trimColor").count).toBe(5);
});
