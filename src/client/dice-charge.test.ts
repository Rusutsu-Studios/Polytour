import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CHARGE_DELAY,
  CHARGE_TIME,
  chargeLevel,
  diceCharge,
} from "./dice-charge.js";

const held = (time: number) => {
  diceCharge.hold(2);
  vi.advanceTimersByTime(time);
};

describe("the charge of a throw", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    diceCharge.clear();
    vi.useRealTimers();
  });

  it("leaves a quick press without any power", () => {
    held(CHARGE_DELAY - 20);
    expect(diceCharge.release()).toBeUndefined();
    expect(diceCharge.get()).toBeNull();
  });

  it("grows while the button is held, up to 100", () => {
    held(CHARGE_DELAY + CHARGE_TIME / 2);
    expect(diceCharge.release()).toBe(50);
    held(CHARGE_DELAY + 1);
    expect(diceCharge.release()).toBe(1);
    held(60_000);
    expect(diceCharge.release()).toBe(100);
  });

  it("keeps the power of the throw until the dice roll, or for a moment", () => {
    held(CHARGE_DELAY + CHARGE_TIME / 4);
    diceCharge.release();
    const thrown = diceCharge.get();
    if (!thrown) throw new Error("The throw is forgotten");
    expect(chargeLevel(thrown, performance.now() + 500)).toBeCloseTo(0.25);
    // Leaving the button now changes nothing: the dice are gone.
    diceCharge.cancel();
    expect(diceCharge.get()).toBe(thrown);
    // Released twice, it is still a single throw.
    expect(diceCharge.release()).toBeUndefined();
    vi.advanceTimersByTime(2_000);
    expect(diceCharge.get()).toBeNull();
  });

  it("tells who listens, and forgets a button that is left", () => {
    const heard = vi.fn();
    const stop = diceCharge.subscribe(heard);
    held(CHARGE_DELAY + 100);
    expect(heard).toHaveBeenCalledTimes(1);
    diceCharge.cancel();
    expect(heard).toHaveBeenCalledTimes(2);
    expect(diceCharge.get()).toBeNull();
    stop();
    diceCharge.hold(0);
    expect(heard).toHaveBeenCalledTimes(2);
  });
});
