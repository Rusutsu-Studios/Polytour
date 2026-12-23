import { describe, expect, it } from "vitest";
import {
  type Allowances,
  allowChange,
  allowSoloPause,
  CHANGE_LIMITS,
} from "./change-allowance.js";

const NOW = 1_800_000_000_000;
const { device, room, soloPause } = CHANGE_LIMITS;

/** How many changes go through at this very moment, up to `wanted`. */
function count(
  wanted: number,
  spend: (saved: Allowances | null) => Allowances | null,
  saved: Allowances | null = null,
) {
  let done = 0;
  let left = saved;
  for (; done < wanted; done++) {
    const next = spend(left);
    if (!next) break;
    left = next;
  }
  return { done, left };
}

describe("Changes a room stores for its people", () => {
  it("lets a device make forty at once, then one more every three seconds", () => {
    const spend = (at: number) => (saved: Allowances | null) =>
      allowChange(saved, "a", false, at);
    const first = count(100, spend(NOW));
    expect(first.done).toBe(device.burst);
    const later = NOW + device.every;
    expect(count(100, spend(later - 1), first.left).done).toBe(0);
    expect(count(100, spend(later), first.left).done).toBe(1);
    // A quiet minute gives twenty back, and a long break everything.
    expect(count(100, spend(NOW + 60_000), first.left).done).toBe(20);
    expect(count(100, spend(NOW + 3_600_000), first.left).done).toBe(
      device.burst,
    );
  });

  it("shares one allowance between everyone, which never holds the leader up", () => {
    let left: Allowances | null = null;
    let total = 0;
    for (const guest of ["a", "b", "c", "d"]) {
      const spent = count(
        device.burst,
        (saved) => allowChange(saved, guest, false, NOW),
        left,
      );
      total += spent.done;
      left = spent.left;
    }
    expect(total).toBe(room.burst);
    expect(allowChange(left, "e", false, NOW)).toBeNull();
    const leader = count(
      100,
      (saved) => allowChange(saved, "leader", true, NOW),
      left,
    );
    expect(leader.done).toBe(device.burst);
    // What the leader did does not lengthen the wait of the others.
    expect(
      allowChange(leader.left, "e", false, NOW + room.every),
    ).not.toBeNull();
  });

  it("counts the pauses of someone alone apart, and forgets what is whole again", () => {
    const spend = (saved: Allowances | null) => allowSoloPause(saved, NOW);
    const { done, left } = count(100, spend);
    expect(done).toBe(soloPause.burst);
    expect(allowChange(left, "a", false, NOW)).not.toBeNull();
    const rested = allowChange(left, "a", false, NOW + 86_400_000);
    expect(Object.keys(rested ?? {}).sort()).toEqual(["device:a", "room"]);
  });
});
