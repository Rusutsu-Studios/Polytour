// Runs inside Chromium for tools/audio/build.ts: decodes a source file, trims
// it, brings it to the target loudness and encodes it as Opus. Loudness follows
// ITU-R BS.1770 (K-weighting, 400 ms blocks); its published coefficients are for
// 48 kHz, which is also the Opus rate, so everything is resampled to that.

const RATE = 48_000;
const BLOCK = 0.4 * RATE;
const K_WEIGHTING = [
  {
    b: [1.53512485958697, -2.69169618940638, 1.19839281085285],
    a: [-1.69065929318241, 0.73248077421585],
  },
  { b: [1, -2, 1], a: [-1.99004745483398, 0.99007225036621] },
];
const db = (value) => 20 * Math.log10(value);
const gainOf = (decibels) => 10 ** (decibels / 20);

function filter(input, { b, a }) {
  const output = new Float32Array(input.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let index = 0; index < input.length; index++) {
    const x = input[index];
    const y = b[0] * x + b[1] * x1 + b[2] * x2 - a[0] * y1 - a[1] * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    output[index] = y;
  }
  return output;
}

/** Mean square of every 400 ms block, four per window length, all channels. */
function blockPowers(channels) {
  const weighted = channels.map((channel) =>
    K_WEIGHTING.reduce(filter, channel),
  );
  const length = channels[0].length;
  const powers = [];
  for (let start = 0; start === 0 || start + BLOCK <= length; ) {
    let sum = 0;
    for (const channel of weighted)
      for (let index = start; index < Math.min(start + BLOCK, length); index++)
        sum += channel[index] ** 2;
    powers.push(sum / BLOCK);
    start += BLOCK / 4;
  }
  return powers;
}
const loudness = (power) => -0.691 + 10 * Math.log10(power);
const mean = (values) =>
  values.reduce((total, value) => total + value, 0) / values.length;

/** Integrated (gated) loudness for music, the loudest 400 ms for an effect. */
function measure(channels, kind) {
  const powers = blockPowers(channels);
  if (kind === "effect") return loudness(Math.max(...powers));
  const audible = powers.filter((power) => loudness(power) > -70);
  const gate = loudness(mean(audible)) - 10;
  return loudness(mean(audible.filter((power) => loudness(power) > gate)));
}

const peakOf = (channels) => {
  let peak = 0;
  for (const channel of channels)
    for (const sample of channel) peak = Math.max(peak, Math.abs(sample));
  return peak;
};

/** Look-ahead peak limiter: 4 ms of attack, 80 ms of release, no overshoot. */
function limit(channels, ceiling) {
  const attack = Math.round(0.004 * RATE);
  const release = Math.exp(-1 / (0.08 * RATE));
  const length = channels[0].length;
  const wanted = new Float32Array(length).fill(1);
  for (let index = 0; index < length; index++)
    for (const channel of channels)
      wanted[index] = Math.min(
        wanted[index],
        ceiling / Math.max(ceiling, Math.abs(channel[index])),
      );
  const gain = new Float32Array(length);
  let held = 1;
  for (let index = length - 1; index >= 0; index--) {
    held = Math.min(wanted[index], held + (1 - ceiling) / attack);
    gain[index] = held;
  }
  let current = 1;
  for (let index = 0; index < length; index++) {
    current = Math.min(gain[index], 1 - (1 - current) * release);
    for (const channel of channels) channel[index] *= current;
  }
}

async function decode(url) {
  const bytes = await (await fetch(url)).arrayBuffer();
  const buffer = await new OfflineAudioContext(2, 1, RATE).decodeAudioData(
    bytes,
  );
  return Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, i) =>
    buffer.getChannelData(i).slice(),
  );
}

function trim(channels, { start, duration, threshold }) {
  const from = Math.round((start ?? 0) * RATE);
  let first = from;
  let last = Math.min(
    channels[0].length,
    duration ? from + Math.round(duration * RATE) : Number.POSITIVE_INFINITY,
  );
  const floor = gainOf(threshold ?? -60) * peakOf(channels);
  const silent = (index) =>
    channels.every((channel) => Math.abs(channel[index]) < floor);
  while (first < last && silent(first)) first++;
  while (last > first && silent(last - 1)) last--;
  // Keep a few milliseconds before the attack: a hard cut there clicks.
  first = Math.max(from, first - Math.round(0.003 * RATE));
  return channels.map((channel) => channel.slice(first, last));
}

function fade(channels, seconds, direction) {
  const length = Math.min(channels[0].length, Math.round(seconds * RATE));
  for (const channel of channels)
    for (let index = 0; index < length; index++) {
      const at = direction === "in" ? index : channel.length - 1 - index;
      channel[at] *= Math.sin(((index / length) * Math.PI) / 2) ** 2;
    }
}

/** Plays `opening` from its beginning, then `channels` over its last ring. */
function open(channels, opening, { at, level }, kind) {
  const start = Math.round(at * RATE);
  const gain = gainOf(measure(channels, kind) + level - measure(opening, kind));
  return channels.map((channel, index) => {
    const first = opening[index] ?? opening[0];
    const mixed = new Float32Array(
      Math.max(first.length, start + channel.length),
    );
    mixed.set(channel, start);
    for (let frame = 0; frame < first.length; frame++)
      mixed[frame] += first[frame] * gain;
    return mixed;
  });
}

async function encode(channels, bitrate) {
  const chunks = [];
  let description = null;
  let failure = null;
  const encoder = new AudioEncoder({
    output: (chunk, metadata) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      description ??= metadata?.decoderConfig?.description ?? null;
      chunks.push({ time: chunk.timestamp, data: toBase64(data) });
    },
    error: (error) => {
      failure = error;
    },
  });
  encoder.configure({
    codec: "opus",
    sampleRate: RATE,
    numberOfChannels: channels.length,
    bitrate,
    opus: { application: "audio", complexity: 10 },
  });
  const step = RATE;
  for (let start = 0; start < channels[0].length; start += step) {
    const frames = Math.min(step, channels[0].length - start);
    const data = new Float32Array(frames * channels.length);
    channels.forEach((channel, index) => {
      data.set(channel.subarray(start, start + frames), index * frames);
    });
    encoder.encode(
      new AudioData({
        format: "f32-planar",
        sampleRate: RATE,
        numberOfFrames: frames,
        numberOfChannels: channels.length,
        timestamp: Math.round((start / RATE) * 1e6),
        data,
      }),
    );
  }
  await encoder.flush();
  if (failure) throw failure;
  return { chunks, head: toBase64(new Uint8Array(description)) };
}

function toBase64(bytes) {
  let text = "";
  for (let start = 0; start < bytes.length; start += 0x8000)
    text += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  return btoa(text);
}

window.buildAudio = async (url, options) => {
  let channels = trim(await decode(url), options);
  if (options.loop) {
    // Each pass starts on the beat, over the ringing tail of the one before.
    const { every, times } = options.loop;
    const period = Math.round(every * RATE);
    channels = channels.map((channel) => {
      const looped = new Float32Array(period * (times - 1) + channel.length);
      for (let pass = 0; pass < times; pass++)
        for (let index = 0; index < channel.length; index++)
          looped[pass * period + index] += channel[index];
      return looped;
    });
  }
  if (options.fadeIn) fade(channels, options.fadeIn, "in");
  if (options.fadeOut) fade(channels, options.fadeOut, "out");
  if (options.opening)
    channels = open(
      channels,
      await decode(options.openingUrl),
      options.opening,
      options.kind,
    );
  const before = measure(channels, options.kind);
  const peakBefore = db(peakOf(channels));
  const ceiling = gainOf(options.peak);
  // Limiting a sharp attack lowers its loudness, so settle in a few passes.
  let gain = options.loudness - before;
  let levelled = channels;
  for (let pass = 0; pass < 4; pass++) {
    levelled = channels.map((channel) =>
      channel.map((sample) => sample * gainOf(gain)),
    );
    limit(levelled, ceiling);
    gain += options.loudness - measure(levelled, options.kind);
  }
  return {
    ...(await encode(levelled, options.bitrate)),
    channels: levelled.length,
    frames: levelled[0].length,
    report: {
      before,
      peakBefore,
      after: measure(levelled, options.kind),
      peakAfter: db(peakOf(levelled)),
    },
  };
};

/** Decodes a finished file the way a player's browser does, and measures it. */
window.checkAudio = async (url, kind) => {
  const channels = await decode(url);
  return {
    seconds: channels[0].length / RATE,
    loudness: measure(channels, kind),
    peak: db(peakOf(channels)),
  };
};
