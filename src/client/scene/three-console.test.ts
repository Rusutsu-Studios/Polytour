import { Clock, error, warn } from "three";
import { afterEach, expect, it, vi } from "vitest";
import "./three-console.js";

afterEach(() => {
  vi.restoreAllMocks();
});

it("keeps quiet about the clock of React Three Fiber only", () => {
  const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
  const failed = vi.spyOn(console, "error").mockImplementation(() => {});

  new Clock();
  expect(warned).not.toHaveBeenCalled();

  warn("Texture: too large.", 4096);
  error("WebGLProgram: shader error.");
  expect(warned).toHaveBeenCalledExactlyOnceWith(
    "THREE.Texture: too large.",
    4096,
  );
  expect(failed).toHaveBeenCalledExactlyOnceWith(
    "THREE.WebGLProgram: shader error.",
  );
});
