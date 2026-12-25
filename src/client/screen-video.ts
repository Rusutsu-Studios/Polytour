import picture from "./black-picture.webm";

/**
 * Smart televisions start their screen saver after a few minutes without a press
 * on the remote, and pay no attention to a wake lock. LG only holds it back for a
 * video that fills the whole page from its corner, without a border, a transform
 * or an opacity. So a black one plays behind the game, which covers it entirely.
 *
 * They also play one media at a time: a second one stops the first. So the music
 * plays inside such a video, and a silent clip only stands in while there is none.
 *
 * The clip has one small image a second, to cost nothing beside the board:
 * ffmpeg -f lavfi -i color=c=black:s=640x360:r=1:d=360 -c:v libvpx-vp9 -b:v 0
 *   -crf 50 -g 5 -cluster_time_limit 5000 black-picture.webm
 */
const PICTURE_TYPE = 'video/webm; codecs="vp9"';
const MUSIC_TYPE = 'audio/webm; codecs="opus"';
/** Seconds. Every piece of music has to be shorter: a test compares them. */
export const PICTURE_LENGTH = 360;

/** How many parts of the page want the screen on. */
let wanted = 0;
const music = new Set<HTMLVideoElement>();
let standIn: HTMLVideoElement | null = null;
/** A television that cannot join the two keeps its music, without the picture. */
let joins = true;

function screenVideo(): HTMLVideoElement {
  const video = document.createElement("video");
  video.className = "screen-video";
  video.playsInline = true;
  video.disablePictureInPicture = true;
  video.tabIndex = -1;
  video.setAttribute("aria-hidden", "true");
  document.body.prepend(video);
  return video;
}

function dispose(video: HTMLVideoElement) {
  video.pause();
  // Dropping the source is what frees the television's only player.
  video.removeAttribute("src");
  video.load();
  video.remove();
}

function update() {
  document.documentElement.toggleAttribute("data-screen-on", wanted > 0);
  if (wanted > 0 && music.size === 0 && !document.hidden) {
    if (!standIn) {
      standIn = screenVideo();
      standIn.muted = true;
      standIn.loop = true;
      standIn.src = picture;
    }
    // Refused, or taken over by another media: the screen may sleep.
    void standIn.play().catch(() => {});
  } else if (standIn) {
    dispose(standIn);
    standIn = null;
  }
}

/** Keeps a television on until the returned function is called. */
export function playScreenVideo(): () => void {
  if (wanted === 0) document.addEventListener("visibilitychange", update);
  wanted += 1;
  update();
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    wanted -= 1;
    if (wanted === 0) document.removeEventListener("visibilitychange", update);
    update();
  };
}

/** What plays a piece of music: a plain player, or a video on a television. */
export type MusicMedia = {
  readonly media: HTMLMediaElement;
  /** Resolves once the piece can play. */
  load: (file: Blob) => Promise<void>;
  /** Around the time it plays: nothing else may. */
  begin: () => void;
  end: () => void;
  /** Frees the player and the file. */
  unload: () => void;
};

const appended = (buffer: SourceBuffer, data: ArrayBuffer) =>
  new Promise<void>((resolve, reject) => {
    buffer.addEventListener("updateend", () => resolve(), { once: true });
    buffer.addEventListener("error", () => reject(new Error("No picture")), {
      once: true,
    });
    buffer.appendBuffer(data);
  });

/** A piece of music with the black picture, in one video behind the game. */
export function openMusicVideo(): MusicMedia {
  const media = screenVideo();
  let source: string | null = null;
  let unloaded = false;
  const show = (from: Blob | MediaSource) => {
    if (source !== null) URL.revokeObjectURL(source);
    source = URL.createObjectURL(from);
    media.src = source;
  };
  const join = async (file: Blob) => {
    const [sound, image] = await Promise.all([
      file.arrayBuffer(),
      fetch(picture).then((response) => {
        if (!response.ok) throw new Error(`No picture: ${response.status}`);
        return response.arrayBuffer();
      }),
    ]);
    const both = new MediaSource();
    const open = new Promise((resolve) =>
      both.addEventListener("sourceopen", resolve, { once: true }),
    );
    if (unloaded) return;
    show(both);
    await open;
    const soundBuffer = both.addSourceBuffer(MUSIC_TYPE);
    const imageBuffer = both.addSourceBuffer(PICTURE_TYPE);
    await appended(soundBuffer, sound);
    // The picture ends with the piece, which keeps its own length.
    imageBuffer.appendWindowEnd = soundBuffer.buffered.end(0);
    await appended(imageBuffer, image);
    both.endOfStream();
  };
  return {
    media,
    load: async (file) => {
      try {
        if (joins) return await join(file);
      } catch {
        if (unloaded) return;
        joins = false;
      }
      show(file);
    },
    begin: () => {
      music.add(media);
      update();
    },
    end: () => {
      if (music.delete(media)) update();
    },
    unload: () => {
      unloaded = true;
      dispose(media);
      if (source !== null) URL.revokeObjectURL(source);
      source = null;
      if (music.delete(media)) update();
    },
  };
}
