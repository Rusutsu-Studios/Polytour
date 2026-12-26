import { audioUrl, type MusicId, type SoundId } from "./catalogue.js";
import { mp3Length, mp3Url, silenceBefore } from "./mp3.js";

export type Decoded = {
  buffer: AudioBuffer;
  /** Seconds into it at which the sound begins. */
  from: number;
  /** What it was made of, for the diagnostics. */
  file: "MP3" | "WebM";
};
/** A file kept as it came, a few megabytes where its sound takes tens. */
export type SoundFile = { decode: () => Promise<Decoded> };

/**
 * Fetches a file for an iPhone. It plays the MP3, and asks for the .webm of the
 * others only when it cannot decode that.
 */
export async function openSoundFile(
  id: MusicId | SoundId,
  decoder: BaseAudioContext,
  note: (what: string, error: unknown) => void,
  signal?: AbortSignal,
): Promise<SoundFile> {
  const download = async (url: string) => {
    try {
      const response = await fetch(url, { signal });
      if (!response.ok) throw new Error(`No sound: ${response.status}`);
      return await response.arrayBuffer();
    } catch (error) {
      if (!signal?.aborted) note(id, error);
      throw error;
    }
  };
  const webm = audioUrl(id);
  let file: Decoded["file"] = "MP3";
  let bytes = await download(mp3Url(webm));
  const decode = async (): Promise<Decoded> => {
    try {
      const length = file === "MP3" ? mp3Length(bytes) : null;
      // A decoder keeps what it is given: it gets a copy.
      const buffer = await decoder.decodeAudioData(bytes.slice(0));
      if (buffer.length === 0) throw new Error("Empty sound");
      return { buffer, from: silenceBefore(buffer.duration, length), file };
    } catch (error) {
      note(`${id} ${file}`, error);
      if (file === "WebM") throw error;
      bytes = await download(webm);
      file = "WebM";
      return decode();
    }
  };
  return { decode };
}
