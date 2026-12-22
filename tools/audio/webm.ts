// A minimal WebM (Matroska) writer for one Opus track: enough for a browser to
// stream a file, know its length and seek in it.

type OpusTrack = {
  /** The OpusHead packet of the encoder. */
  head: Buffer;
  channels: number;
  /** Samples at 48 kHz, without the encoder's own delay. */
  frames: number;
  chunks: readonly { /** Microseconds. */ time: number; data: Buffer }[];
};

function size(length: number): Buffer {
  const bytes = Buffer.alloc(8);
  bytes.writeBigUInt64BE(BigInt(length) | (1n << 56n));
  return bytes;
}
function element(id: number, content: Buffer | readonly Buffer[]): Buffer {
  const body = Buffer.isBuffer(content) ? content : Buffer.concat(content);
  const hex = id.toString(16);
  return Buffer.concat([Buffer.from(hex, "hex"), size(body.length), body]);
}
function uint(id: number, value: number): Buffer {
  const bytes = Buffer.alloc(8);
  bytes.writeBigUInt64BE(BigInt(value));
  return element(id, bytes);
}
function float(id: number, value: number): Buffer {
  const bytes = Buffer.alloc(8);
  bytes.writeDoubleBE(value);
  return element(id, bytes);
}
const text = (id: number, value: string) =>
  element(id, Buffer.from(value, "utf8"));

const CLUSTER_MS = 5_000;

export function writeWebm({ head, channels, frames, chunks }: OpusTrack) {
  // Opus decoders drop the encoder delay (pre-skip), given in nanoseconds.
  const preSkip = head.readUInt16LE(10);
  const delay = Math.round((preSkip / 48_000) * 1e9);
  const header = element(0x1a45dfa3, [
    uint(0x4286, 1),
    uint(0x42f7, 1),
    uint(0x42f2, 4),
    uint(0x42f3, 8),
    text(0x4282, "webm"),
    uint(0x4287, 4),
    uint(0x4285, 2),
  ]);
  const info = element(0x1549a966, [
    uint(0x2ad7b1, 1_000_000),
    text(0x4d80, "polytour"),
    text(0x5741, "polytour"),
    float(0x4489, (frames / 48_000) * 1000),
  ]);
  const tracks = element(0x1654ae6b, [
    element(0xae, [
      uint(0xd7, 1),
      uint(0x73c5, 1),
      uint(0x83, 2),
      text(0x86, "A_OPUS"),
      uint(0x56aa, delay),
      uint(0x56bb, 80_000_000),
      element(0x63a2, head),
      element(0xe1, [float(0xb5, 48_000), uint(0x9f, channels)]),
    ]),
  ]);
  const clusters: { time: number; bytes: Buffer }[] = [];
  let blocks: Buffer[] = [];
  let start = 0;
  const flush = () => {
    if (!blocks.length) return;
    clusters.push({
      time: start,
      bytes: element(0x1f43b675, [uint(0xe7, start), ...blocks]),
    });
    blocks = [];
  };
  for (const { time, data } of chunks) {
    const milliseconds = Math.round(time / 1000);
    if (!blocks.length || milliseconds - start >= CLUSTER_MS) {
      flush();
      start = milliseconds;
    }
    const block = Buffer.alloc(4);
    block.writeUInt8(0x81, 0);
    block.writeInt16BE(milliseconds - start, 1);
    block.writeUInt8(0x80, 3);
    blocks.push(element(0xa3, [block, data]));
  }
  flush();
  // Cue positions count from the start of the segment content. Every number
  // is written on a fixed width, so the size is known before the values are.
  const cues = (offset: number) => {
    let position = offset;
    return element(
      0x1c53bb6b,
      clusters.map(({ time, bytes }) => {
        const point = element(0xbb, [
          uint(0xb3, time),
          element(0xb7, [uint(0xf7, 1), uint(0xf1, position)]),
        ]);
        position += bytes.length;
        return point;
      }),
    );
  };
  const before = info.length + tracks.length;
  const index = cues(before + cues(0).length);
  return Buffer.concat([
    header,
    element(0x18538067, [
      info,
      tracks,
      index,
      ...clusters.map((cluster) => cluster.bytes),
    ]),
  ]);
}
