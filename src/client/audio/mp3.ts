/**
 * The files an iPhone plays, one beside each .webm: its browsers have always
 * decoded MP3. Made by tools/audio/mp3.ts, which reads this file too: no import.
 */

/**
 * Hertz, of the music files and of what they are decoded to: the longest piece
 * then takes 72 MB of memory instead of 108. At 96 kbps an MP3 has nothing above
 * 16 kHz anyway. The effects keep 48 kHz.
 */
export const MUSIC_RATE = 32_000;

export const mp3Url = (webmUrl: string) => webmUrl.replace(/webm$/, "mp3");

/** Samples in a frame, and those of silence that every decoder adds in front. */
const FRAME = 1_152;
const DECODER_DELAY = 529;
const RATES = [44_100, 48_000, 32_000];
/** The word that opens what the encoder says of itself, and what follows it. */
const INFO = [0x49, 0x6e, 0x66, 0x6f];
const FRAMES_AT = 8;
const SILENCE_AT = 141;

/** All in seconds. */
export type Mp3Length = {
  /** Of the sound, as in the original. */
  sound: number;
  /** The silence that an MP3 adds in front of it, and in all. */
  before: number;
  added: number;
  /** The frame that says all this, silent where a decoder plays it too. */
  frame: number;
};

/** What the first frame of our files says of their length, or null. */
export function mp3Length(file: ArrayBuffer): Mp3Length | null {
  const bytes = new Uint8Array(file, 0, Math.min(file.byteLength, 256));
  const at = bytes.findIndex((_, index) =>
    INFO.every((code, next) => bytes[index + next] === code),
  );
  const rate = RATES[((bytes[2] ?? 0) >> 2) & 3];
  if (at < 0 || !rate || at + SILENCE_AT + 4 > bytes.length) return null;
  const view = new DataView(file, at);
  // Twelve bits for what the encoder added in front, twelve for the end.
  const silence = view.getUint32(SILENCE_AT) >>> 8;
  const added = (silence >> 12) + (silence & 0xfff);
  return {
    sound: (view.getUint32(FRAMES_AT) * FRAME - added) / rate,
    before: ((silence >> 12) + DECODER_DELAY) / rate,
    added: added / rate,
    frame: FRAME / rate,
  };
}

/**
 * Seconds of silence before the sound in what a browser decoded. Chromium takes
 * out what the encoder added, others may not, or keep the first frame as well:
 * the length of the result tells which. 35 ms late would be heard beside a
 * television.
 */
export function silenceBefore(decoded: number, file: Mp3Length | null): number {
  if (!file) return 0;
  const extra = decoded - file.sound;
  // Nearer to what the silence at the end alone would leave than to all of it.
  if (extra < file.added - file.before / 2) return 0;
  return extra < file.added + file.frame / 2
    ? file.before
    : file.before + file.frame;
}
