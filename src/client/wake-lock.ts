import { onTelevision } from "./display.js";

/** The parts of the browser used here: older televisions lack some of them. */
type Lock = { release(): Promise<void> };
export type WakePage = Pick<
  EventTarget,
  "addEventListener" | "removeEventListener"
> & { readonly visibilityState: string };
export type WakeDevice = {
  readonly wakeLock?: { request(type: "screen"): Promise<Lock> };
};

/**
 * Keeps the screen on while people play in front of it: nobody touches a
 * television for minutes. A browser drops the lock with a hidden page, so it is
 * asked for again when the page comes back. Returns how to let the screen sleep.
 */
export function keepAwake(
  page: WakePage = document,
  device: WakeDevice = navigator as WakeDevice,
): () => void {
  const { wakeLock } = device;
  if (!wakeLock) return () => {};
  let wanted = true;
  let lock: Lock | null = null;
  let asking = false;
  const release = (held: Lock) => void held.release().catch(() => {});
  const ask = async () => {
    if (asking || !wanted || page.visibilityState !== "visible") return;
    asking = true;
    try {
      const granted = await wakeLock.request("screen");
      if (wanted) lock = granted;
      else release(granted);
    } catch {
      // A low battery or the browser's own rules: the screen may sleep.
    } finally {
      asking = false;
    }
  };
  const seen = () => void ask();
  page.addEventListener("visibilitychange", seen);
  void ask();
  return () => {
    wanted = false;
    page.removeEventListener("visibilitychange", seen);
    if (lock) release(lock);
    lock = null;
  };
}

/**
 * Keeps the screen on, whatever it is: a television's own browser ignores the
 * lock and only stays on for a video.
 */
export function keepScreenOn(): () => void {
  const release = keepAwake();
  if (!onTelevision()) return release;
  let wanted = true;
  let stop: (() => void) | undefined;
  import("./screen-video.js").then(
    ({ playScreenVideo }) => {
      if (wanted) stop = playScreenVideo();
    },
    () => {},
  );
  return () => {
    wanted = false;
    release();
    stop?.();
  };
}
