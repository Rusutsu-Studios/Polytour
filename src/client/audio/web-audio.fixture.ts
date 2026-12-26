import { vi } from "vitest";

/** Follows its schedule by the clock of its context, like the real one. */
class FakeParam {
  /** Every speed or level it was ever told to take. */
  asked: number[] = [];
  private events: { value: number; time: number; ramp: boolean }[] = [];
  private base: number;
  private clock: () => number;
  constructor(value: number, clock: () => number) {
    this.base = value;
    this.clock = clock;
  }
  at(time: number): number {
    let value = this.base;
    let since = Number.NEGATIVE_INFINITY;
    for (const event of this.events) {
      if (event.time > time) {
        if (!event.ramp) return value;
        const part = (time - since) / (event.time - since);
        return value + (event.value - value) * Math.max(0, part);
      }
      value = event.value;
      since = event.time;
    }
    return value;
  }
  get value() {
    return this.at(this.clock());
  }
  set value(value: number) {
    this.asked.push(value);
    this.events = [];
    this.base = value;
  }
  /** All of it, as we call it; what has been heard stays as it was. */
  cancelScheduledValues() {
    const time = this.clock();
    const value = this.at(time);
    const ramp = this.events.find((event) => event.time > time)?.ramp ?? false;
    this.events = this.events.filter((event) => event.time <= time);
    this.events.push({ value, time, ramp });
  }
  setValueAtTime(value: number, time: number) {
    this.asked.push(value);
    this.events.push({ value, time, ramp: false });
  }
  linearRampToValueAtTime(value: number, time: number) {
    this.asked.push(value);
    this.events.push({ value, time, ramp: true });
  }
}

export class FakeNode {
  to: FakeNode | null = null;
  connect<Target extends FakeNode>(target: Target) {
    this.to = target;
    return target;
  }
  disconnect() {
    this.to = null;
  }
  /** How much of a sound here reaches the loudspeaker. */
  reach(): number {
    return this.to?.reach() ?? 0;
  }
}
class Loudspeaker extends FakeNode {
  override reach() {
    return 1;
  }
}
export class FakeGain extends FakeNode {
  gain: FakeParam;
  constructor(clock: () => number) {
    super();
    this.gain = new FakeParam(1, clock);
  }
  override reach() {
    return this.gain.value * super.reach();
  }
}
export type FakeBuffer = { duration: number; length: number };
export class FakeSource extends FakeNode {
  buffer: FakeBuffer | null = null;
  onended: (() => void) | null = null;
  playbackRate: FakeParam;
  started: { when: number; offset: number } | null = null;
  stopped = Number.POSITIVE_INFINITY;
  private end: ReturnType<typeof setTimeout> | undefined;
  private context: FakeContext;
  constructor(context: FakeContext) {
    super();
    this.context = context;
    this.playbackRate = new FakeParam(1, () => context.currentTime);
  }
  start(when = 0, offset = 0) {
    const { currentTime } = this.context;
    this.started = { when: Math.max(when, currentTime), offset };
    this.endIn(
      this.started.when - currentTime + (this.buffer?.duration ?? 0) - offset,
    );
  }
  stop(when = 0) {
    this.stopped = Math.max(when, this.context.currentTime);
    this.endIn(this.stopped - this.context.currentTime);
  }
  private endIn(seconds: number) {
    clearTimeout(this.end);
    this.end = setTimeout(() => this.onended?.(), seconds * 1_000);
  }
  /** Seconds into its buffer, or null while it makes no sound. */
  place(time = this.context.exactTime): number | null {
    const { started, buffer } = this;
    if (!started || !buffer || time < started.when || time >= this.stopped)
      return null;
    let place = started.offset;
    const step = 0.005;
    for (let at = started.when; at < time; at += step)
      place += Math.min(step, time - at) * this.playbackRate.at(at);
    return place < buffer.duration ? place : null;
  }
}

/** The output of a phone: its clock runs with that of the test, or stands still. */
export class FakeContext extends EventTarget {
  state = "suspended";
  sampleRate = 48_000;
  outputLatency = 0;
  baseLatency = 0;
  /** Seconds: its clock is only told in steps of this length. */
  step = 0;
  /** What `resume()` does: a phone may refuse, or leave it for later. */
  onResume: () => Promise<void> = () => Promise.resolve().then(this.run);
  sources: FakeSource[] = [];
  destination = new Loudspeaker();
  private played = 0;
  private since = 0;

  get exactTime() {
    return this.state === "running"
      ? this.played + (performance.now() - this.since) / 1_000
      : this.played;
  }
  get currentTime() {
    const { exactTime, step } = this;
    return step ? Math.floor(exactTime / step + 1e-9) * step : exactTime;
  }
  private become(state: string) {
    if (state === this.state) return;
    this.played = this.exactTime;
    this.since = performance.now();
    this.state = state;
    this.dispatchEvent(new Event("statechange"));
  }
  run = () => this.become("running");
  interrupt = () => this.become("interrupted");
  resume = vi.fn(() => this.onResume());
  suspend = vi.fn(() => Promise.resolve().then(() => this.become("suspended")));
  createGain = () => new FakeGain(() => this.currentTime);
  createBuffer = (_: number, length: number, rate: number): FakeBuffer => ({
    duration: length / rate,
    length,
  });
  createBufferSource = () => {
    const source = new FakeSource(this);
    this.sources.push(source);
    return source;
  };
  createAnalyser = () =>
    Object.assign(new FakeNode(), {
      fftSize: 4,
      getFloatTimeDomainData: (samples: Float32Array) => samples.fill(0.1),
    });
  decodeAudioData = vi.fn(
    async (_: ArrayBuffer): Promise<FakeBuffer> => ({
      duration: 1,
      length: 48_000,
    }),
  );

  /** What is heard now: where each sound is, and how loud. */
  heard = () =>
    this.state !== "running"
      ? []
      : this.sources.flatMap((source) => {
          const place = source.place(this.exactTime - this.outputLatency);
          const gain = source.reach();
          return place === null || gain < 1e-6 ? [] : [{ place, gain }];
        });
  /** Sources that still hold a decoded sound in memory. */
  held = () => this.sources.filter(({ buffer }) => buffer).length;
  asContext = () => this as unknown as AudioContext;
}
