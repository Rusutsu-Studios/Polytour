import { describe, expect, it, vi } from "vitest";
import { keepAwake } from "./wake-lock.js";

function television() {
  const page = Object.assign(new EventTarget(), { visibilityState: "visible" });
  const release = vi.fn(async () => {});
  const request = vi.fn(async () => ({ release }));
  return { page, release, request, device: { wakeLock: { request } } };
}
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("a television that stays on", () => {
  it("does nothing where the browser cannot keep the screen on", () => {
    const { page } = television();
    expect(() => keepAwake(page, {})()).not.toThrow();
  });
  it("asks again when the page comes back, never while it is hidden", async () => {
    const { page, request, device } = television();
    keepAwake(page, device);
    await settled();
    expect(request).toHaveBeenCalledTimes(1);
    page.visibilityState = "hidden";
    page.dispatchEvent(new Event("visibilitychange"));
    await settled();
    expect(request).toHaveBeenCalledTimes(1);
    page.visibilityState = "visible";
    page.dispatchEvent(new Event("visibilitychange"));
    await settled();
    expect(request).toHaveBeenCalledTimes(2);
  });
  it("lets the screen sleep once the table is left", async () => {
    const { page, release, request, device } = television();
    const stop = keepAwake(page, device);
    await settled();
    stop();
    expect(release).toHaveBeenCalledTimes(1);
    page.dispatchEvent(new Event("visibilitychange"));
    await settled();
    expect(request).toHaveBeenCalledTimes(1);
  });
  it("gives back a lock that arrives after the table is left", async () => {
    const { page, release, device } = television();
    keepAwake(page, device)();
    await settled();
    expect(release).toHaveBeenCalledTimes(1);
  });
  it("tries again after a refusal", async () => {
    const { page, request, device } = television();
    request.mockRejectedValueOnce(new Error("low battery"));
    keepAwake(page, device);
    await settled();
    page.dispatchEvent(new Event("visibilitychange"));
    await settled();
    expect(request).toHaveBeenCalledTimes(2);
  });
});
