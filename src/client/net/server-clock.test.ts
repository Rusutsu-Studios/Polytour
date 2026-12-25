import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ServerClock } from "./server-clock.js";

/** How far the server is ahead of this computer. */
const AHEAD = 7_300;

class FakeSocket {
  readyState = 1;
  sent = 0;
  /** Milliseconds to the server and back, for each message in order. */
  trips: [there: number, back: number][] = [];
  private clock: ServerClock;
  constructor(clock: ServerClock) {
    this.clock = clock;
  }
  send(frame: string) {
    const { type, t } = JSON.parse(frame) as { type: string; t: number };
    expect(type).toBe("ping");
    this.sent += 1;
    const [there, back] = this.trips.shift() ?? [20, 20];
    setTimeout(() => {
      const serverNow = Date.now() + AHEAD;
      setTimeout(() => this.clock.receive(this, { t, serverNow }), back);
    }, there);
  }
}

describe("the time of the server", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const wrongBy = (clock: ServerClock) => clock.now() - Date.now() - AHEAD;

  it("is this computer's own time until a room answers", () => {
    const clock = new ServerClock();
    clock.setWanted(true);
    vi.advanceTimersByTime(60_000);
    expect(clock.now()).toBe(Date.now());
  });

  it("comes from the quickest of a few answers", () => {
    const clock = new ServerClock();
    const socket = new FakeSocket(clock);
    socket.trips = [
      [400, 20],
      [10, 90],
      [15, 16],
      [200, 10],
      [30, 80],
    ];
    clock.setSocket(socket);
    clock.setWanted(true);
    vi.advanceTimersByTime(2_000);
    expect(socket.sent).toBe(5);
    expect(Math.abs(wrongBy(clock))).toBeLessThanOrEqual(1);
  });

  it("asks nothing while nobody needs it, and never wakes a room that sleeps", () => {
    const clock = new ServerClock();
    const socket = new FakeSocket(clock);
    clock.setSocket(socket);
    vi.advanceTimersByTime(600_000);
    clock.heard(socket);
    expect(socket.sent).toBe(0);
    clock.setWanted(true);
    vi.advanceTimersByTime(2_000);
    expect(socket.sent).toBe(5);
    // Muting and unmuting in a row is no reason to ask again.
    for (let index = 0; index < 10; index++) {
      clock.setWanted(false);
      clock.setWanted(true);
    }
    clock.setSocket(socket);
    clock.heard(socket);
    vi.advanceTimersByTime(60_000);
    expect(socket.sent).toBe(5);
    // An hour without a word: the room may sleep.
    vi.advanceTimersByTime(3_600_000);
    expect(socket.sent).toBe(5);
    clock.heard(socket);
    clock.heard(socket);
    vi.advanceTimersByTime(2_000);
    expect(socket.sent).toBe(10);
    clock.setWanted(false);
    vi.advanceTimersByTime(900_000);
    clock.heard(socket);
    expect(socket.sent).toBe(10);
  });

  it("starts again with a new connection and ignores the old one", () => {
    const clock = new ServerClock();
    const old = new FakeSocket(clock);
    clock.setSocket(old);
    clock.setWanted(true);
    vi.advanceTimersByTime(2_000);
    old.readyState = 3;
    vi.advanceTimersByTime(600_000);
    clock.heard(old);
    expect(old.sent).toBe(5);
    const socket = new FakeSocket(clock);
    clock.setSocket(socket);
    vi.advanceTimersByTime(2_000);
    expect(socket.sent).toBe(5);
    clock.receive(old, { t: performance.now(), serverNow: 0 });
    expect(Math.abs(wrongBy(clock))).toBeLessThanOrEqual(1);
  });

  it("leaves out the answer to a proof of life", () => {
    const clock = new ServerClock();
    const socket = new FakeSocket(clock);
    clock.setSocket(socket);
    clock.receive(socket, { t: Date.now(), serverNow: 0 });
    expect(clock.now()).toBe(Date.now());
  });

  it("keeps a good measure against a slow answer, unless it was wrong", () => {
    const clock = new ServerClock();
    const socket = new FakeSocket(clock);
    clock.setSocket(socket);
    clock.setWanted(true);
    vi.advanceTimersByTime(2_000);
    const t = performance.now();
    // 300 ms on the way there, nothing back: read as 150 ms too early.
    vi.advanceTimersByTime(300);
    clock.receive(socket, { t, serverNow: Date.now() + AHEAD });
    expect(Math.abs(wrongBy(clock))).toBeLessThanOrEqual(1);
    // The computer slept for a minute: even a slow answer is better.
    clock.receive(socket, { t, serverNow: Date.now() + AHEAD + 60_000 });
    expect(Math.abs(wrongBy(clock) - 60_000)).toBeLessThanOrEqual(150);
  });
});
