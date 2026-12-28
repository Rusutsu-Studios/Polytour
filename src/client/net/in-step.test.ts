import { describe, expect, it, vi } from "vitest";
import { createInStep } from "./in-step.js";

describe("what a television and its phones tell each other", () => {
  it("says once what happened here, and only while somebody listens", () => {
    const step = createInStep();
    const say = vi.fn();
    step.tell({ type: "shown", seq: 1 });
    step.connect(say);
    expect(step.getSnapshot()).toEqual({
      kept: true,
      shown: 1,
      skipped: 0,
      follows: false,
      music: null,
    });
    step.tell({ type: "shown", seq: 1 });
    expect(say).not.toHaveBeenCalled();
    step.tell({ type: "shown", seq: 4 });
    step.tell({ type: "skip", seq: 4 });
    // Pressed again, or late, for something that is over.
    step.tell({ type: "skip", seq: 4 });
    step.tell({ type: "skip", seq: 2 });
    expect(say.mock.calls).toEqual([
      [{ type: "shown", seq: 4 }],
      [{ type: "skip", seq: 4 }],
    ]);
    step.connect(null);
    step.tell({ type: "skip", seq: 9 });
    expect(say).toHaveBeenCalledTimes(2);
    expect(step.getSnapshot()).toEqual({
      kept: false,
      shown: 9,
      skipped: 9,
      follows: false,
      music: null,
    });
  });

  it("knows a phone, which follows, from a television", () => {
    const step = createInStep();
    step.connect(() => {}, true);
    expect(step.getSnapshot()).toMatchObject({ kept: true, follows: true });
    // It shows the table itself now.
    step.connect(() => {});
    expect(step.getSnapshot()).toMatchObject({ kept: true, follows: false });
    step.connect(null, true);
    expect(step.getSnapshot()).toMatchObject({ kept: false, follows: false });
  });

  it("keeps the last word on the music through a new connection", () => {
    const step = createInStep();
    const say = vi.fn();
    step.connect(say);
    const place = { startsAt: 1_766_000_000_000, late: 812 };
    step.tell({ type: "music", ...place });
    expect(say.mock.calls).toEqual([[{ type: "music", ...place }]]);
    const phone = createInStep();
    phone.connect(() => {}, true);
    phone.hear({ type: "music", ...place });
    phone.reset(40);
    expect(phone.getSnapshot()).toMatchObject({ music: place, shown: 40 });
  });

  it("does not repeat what another television told", () => {
    const step = createInStep();
    const say = vi.fn();
    step.connect(say);
    step.hear({ type: "shown", seq: 6 });
    step.tell({ type: "shown", seq: 6 });
    expect(say).not.toHaveBeenCalled();
    // Whoever skips it has seen it.
    step.hear({ type: "skip", seq: 8 });
    expect(step.getSnapshot()).toMatchObject({ shown: 8, skipped: 8 });
  });

  it("starts again with each match", () => {
    const step = createInStep();
    step.hear({ type: "skip", seq: 300 });
    step.reset(0);
    expect(step.hear({ type: "shown", seq: 1 })).toBe(true);
    expect(step.getSnapshot()).toMatchObject({ shown: 1, skipped: 0 });
  });
});
