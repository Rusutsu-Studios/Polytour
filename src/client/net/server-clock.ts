type ClockSocket = { readyState: number; send: (value: string) => void };

const PINGS = 5;
const PING_GAP = 150;
/** Two clocks drift apart by a few hundredths of a second in this time. */
const MEASURE_EVERY = 5 * 60_000;
/** How far two computer clocks drift apart, at worst: 0.1 ms each second. */
const DRIFT = 1e-4;

/**
 * The time of the server, for what all players live at the same moment. A
 * computer's own clock can be seconds or minutes off.
 *
 * A message wakes a room that sleeps, which costs money. So this measures only
 * while somebody needs it: once on arrival, then when the room has just spoken.
 * Until the first answer, and out of a room, this is the computer's own time.
 */
export class ServerClock {
  /** `error` is the most this can be wrong by when it was measured. */
  private measured: { offset: number; error: number; at: number } | null = null;
  private socket: ClockSocket | null = null;
  private wanted = false;
  private lastMeasure: number | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  now(): number {
    return this.measured
      ? performance.now() + this.measured.offset
      : Date.now();
  }

  /** The room answers pings on this socket: it has welcomed the player. */
  setSocket(socket: ClockSocket) {
    if (socket === this.socket) return;
    this.socket = socket;
    this.lastMeasure = null;
    this.start();
  }

  /** The room has just said something, so it is awake. */
  heard(socket: ClockSocket) {
    if (
      socket === this.socket &&
      this.lastMeasure !== null &&
      performance.now() - this.lastMeasure >= MEASURE_EVERY
    ) {
      this.lastMeasure = null;
      this.start();
    }
  }

  setWanted(wanted: boolean) {
    if (wanted === this.wanted) return;
    this.wanted = wanted;
    this.start();
  }

  receive(socket: ClockSocket, answer: { t: number; serverNow: number }) {
    if (socket !== this.socket) return;
    const now = performance.now();
    const trip = now - answer.t;
    // The proof of life of a page that returns: it carries the time of day.
    if (trip < 0) return;
    // The answer left the server at some point of the trip: take its middle.
    const error = trip / 2;
    const offset = answer.serverNow + error - now;
    const kept = this.measured;
    // A quicker trip is a better measure. One that contradicts what is kept
    // means that this computer slept, or that its room is on another machine.
    if (
      !kept ||
      error <= kept.error + (now - kept.at) * DRIFT ||
      Math.abs(offset - kept.offset) > error
    )
      this.measured = { offset, error, at: now };
  }

  private start() {
    clearTimeout(this.timer);
    if (this.wanted && this.socket && this.lastMeasure === null)
      this.measure(PINGS);
  }

  private measure(left: number) {
    this.lastMeasure = performance.now();
    if (this.socket?.readyState !== 1) return;
    this.socket.send(JSON.stringify({ type: "ping", t: performance.now() }));
    if (left > 1)
      this.timer = setTimeout(() => this.measure(left - 1), PING_GAP);
  }
}

export const serverClock = new ServerClock();
