import film from "./black-picture.mp4";
import picture from "./black-picture.webm";

/**
 * Smart televisions start their screen saver after a few minutes without a press
 * on the remote, and pay no attention to a wake lock. LG only holds it back for a
 * video that fills the whole page from its corner, without a border, a transform
 * or an opacity. So a black one plays behind the game, which covers it entirely.
 *
 * They also play one media at a time: a second one stops the first, and may do so
 * as soon as it is loaded. So the music plays inside such a video, and at most one
 * video of the page ever has a file: what starts takes it from what played. A
 * silent clip only stands in while there is no music to play, and never while a
 * piece that stopped by itself is about to start again.
 *
 * The clips have one small image a second, to cost nothing beside the board. LG
 * does not list WebM among the files its televisions play, but it is what can be
 * joined to the music:
 * ffmpeg -f lavfi -i color=c=black:s=640x360:r=1:d=360 -c:v libvpx-vp9 -b:v 0
 *   -crf 50 -g 5 -cluster_time_limit 5000 black-picture.webm
 * ffmpeg -f lavfi -i color=c=black:s=640x360:r=1:d=360 -c:v libx264 -crf 40
 *   -bf 0 -profile:v main -pix_fmt yuv420p -movflags +faststart -bitexact
 *   black-picture.mp4
 */
const PICTURE_TYPE = 'video/webm; codecs="vp9"';
const MUSIC_TYPE = 'audio/webm; codecs="opus"';
/** Seconds. Every piece of music has to be shorter: a test compares them. */
export const PICTURE_LENGTH = 360;

/**
 * Nobody hears it. At zero, the video counts as a silent one: a browser starts it
 * without a gesture, then stops it at its first sound.
 */
const NOT_SILENT = 0.0001;
/** The silent clip comes back this long after something else stopped it. */
const RESUME_AFTER = 5_000;

/** How many parts of the page want the screen on. */
let wanted = 0;
/** Takes its file from the piece that has the player, while there is one. */
let freePiece: (() => void) | null = null;
let standIn: HTMLVideoElement | null = null;
/**
 * A browser may accept the two files and only then fail to play them together: LG
 * says so of its own. After this many failures in a row, the music plays without
 * a picture. Without one the screen may sleep, so a television that has already
 * played the two together is given longer: something else must have stopped it.
 */
const TRIES = 2;
const TRIES_ONCE_PLAYED = 6;
let tries = TRIES;

function screenVideo(): HTMLVideoElement {
  const video = document.createElement("video");
  video.className = "screen-video";
  video.playsInline = true;
  video.disablePictureInPicture = true;
  video.disableRemotePlayback = true;
  video.tabIndex = -1;
  video.setAttribute("aria-hidden", "true");
  return video;
}

/** Dropping what it plays is what frees the television's only player. */
function dispose(video: HTMLVideoElement) {
  video.pause();
  video.removeAttribute("src");
  video.replaceChildren();
  video.load();
  video.remove();
}

function update() {
  document.documentElement.toggleAttribute("data-screen-on", wanted > 0);
  if (wanted > 0 && !freePiece && !document.hidden) {
    if (!standIn) {
      standIn = screenVideo();
      standIn.muted = true;
      standIn.loop = true;
      // Without a press on the remote, nothing else would start it again.
      standIn.addEventListener("pause", () => setTimeout(update, RESUME_AFTER));
      for (const [src, type] of [
        [film, "video/mp4"],
        [picture, "video/webm"],
      ] as const) {
        const source = document.createElement("source");
        source.src = src;
        source.type = type;
        standIn.append(source);
      }
      document.body.prepend(standIn);
    }
    // Refused: the screen may sleep.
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
  /** Resolves once the piece can start. */
  load: (file: Blob) => Promise<void>;
  /** Just before it starts, and once it no longer plays. */
  begin: () => void;
  end: () => void;
  /** Only there on a television, which can stop a piece by itself. */
  television: {
    /** It has played well for a while. */
    steady: () => void;
    /**
     * It stopped by itself. Its file goes at once, for the television to be done
     * with it before the next start; the player stays with this piece, or the
     * silent clip would come in between. `broken`: it did not play for long.
     */
    stopped: (broken: boolean) => void;
  } | null;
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

/** Downloaded once, for every piece. Without it, one plays without a picture. */
let download: Promise<ArrayBuffer | null> | null = null;
function blackPicture() {
  download ??= fetch(picture)
    .then((response) => {
      if (!response.ok) throw new Error(`No picture: ${response.status}`);
      return response.arrayBuffer();
    })
    .catch(() => {
      download = null;
      return null;
    });
  return download;
}

const joins = () =>
  tries > 0 &&
  typeof MediaSource !== "undefined" &&
  MediaSource.isTypeSupported(PICTURE_TYPE) &&
  MediaSource.isTypeSupported(MUSIC_TYPE);

/** A piece of music with the black picture, in one video behind the game. */
export function openMusicVideo(): MusicMedia {
  const media = screenVideo();
  let file: Blob | null = null;
  let sound: ArrayBuffer | null = null;
  let image: ArrayBuffer | null = null;
  /** What it plays: once this changes, whatever was being joined is dropped. */
  let source: string | null = null;
  let joined = false;

  const show = (from: Blob | MediaSource) => {
    source = URL.createObjectURL(from);
    media.src = source;
  };
  const empty = () => {
    if (source === null) return;
    dispose(media);
    URL.revokeObjectURL(source);
    source = null;
    joined = false;
  };
  const free = () => {
    if (freePiece === free) freePiece = null;
    empty();
  };
  const join = async (music: ArrayBuffer, black: ArrayBuffer) => {
    const both = new MediaSource();
    const open = new Promise((resolve) =>
      both.addEventListener("sourceopen", resolve, { once: true }),
    );
    show(both);
    const mine = source;
    try {
      await open;
      if (source !== mine) return;
      const soundBuffer = both.addSourceBuffer(MUSIC_TYPE);
      const imageBuffer = both.addSourceBuffer(PICTURE_TYPE);
      await appended(soundBuffer, music);
      if (source !== mine) return;
      // The picture ends with the piece, which keeps its own length.
      imageBuffer.appendWindowEnd = soundBuffer.buffered.end(0);
      await appended(imageBuffer, black);
      if (source === mine) both.endOfStream();
    } catch {
      // Whoever listens to the video hears of it like of any other failure.
      if (source === mine) media.dispatchEvent(new Event("error"));
    }
  };

  const end = () => {
    const hadPlayer = freePiece === free;
    free();
    if (hadPlayer) update();
  };
  return {
    media,
    load: async (downloaded) => {
      [image, sound] = await Promise.all([
        blackPicture(),
        downloaded.arrayBuffer(),
      ]);
      file = downloaded;
    },
    begin: () => {
      if (!file) return;
      // Its own file too: a piece that stopped starts again from nothing.
      free();
      freePiece?.();
      freePiece = free;
      update();
      document.body.prepend(media);
      if (media.volume === 0) media.volume = NOT_SILENT;
      if (sound && image && joins()) {
        joined = true;
        void join(sound, image);
      } else show(file);
    },
    end,
    television: {
      steady: () => {
        if (joined) tries = TRIES_ONCE_PLAYED;
      },
      stopped: (broken) => {
        if (joined && broken) tries -= 1;
        empty();
      },
    },
    unload: () => {
      end();
      file = null;
      sound = null;
      image = null;
    },
  };
}
