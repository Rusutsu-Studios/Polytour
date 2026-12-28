/**
 * Every audio file of the game with its origin and licence. The settings show
 * these credits, `tools/audio/build.ts` writes them next to the files, and the
 * players below read the ids. Pure data: no browser API, no import.
 */
export type AudioCredit = {
  readonly title: string;
  readonly author: string;
  readonly source: string;
  readonly license: "CC BY 4.0" | "CC0 1.0";
};

export const LICENSE_LINKS: Record<AudioCredit["license"], string> = {
  "CC BY 4.0": "https://creativecommons.org/licenses/by/4.0/",
  "CC0 1.0": "https://creativecommons.org/publicdomain/zero/1.0/",
};

const macLeod = (title: string, isrc: string): AudioCredit => ({
  title,
  author: "Kevin MacLeod",
  source: `https://incompetech.com/music/royalty-free/index.html?isrc=${isrc}`,
  license: "CC BY 4.0",
});
const freesound = (title: string, author: string, id: number): AudioCredit => ({
  title,
  author,
  source: `https://freesound.org/people/${author}/sounds/${id}/`,
  license: "CC0 1.0",
});
const kenney = (title: string, pack: string): AudioCredit => ({
  title,
  author: "Kenney",
  source: `https://kenney.nl/assets/${pack}`,
  license: "CC0 1.0",
});

export const MUSIC = {
  "local-forecast-elevator": macLeod(
    "Local Forecast - Elevator",
    "USUAN1300012",
  ),
  "bossa-antigua": macLeod("Bossa Antigua", "USUAN1700069"),
  "lobby-time": macLeod("Lobby Time", "USUAN1600054"),
  "bassa-island": macLeod("Bassa Island Game Loop", "USUAN1100840"),
  "plain-loafer": macLeod("Plain Loafer", "USUAN1100111"),
  "peppy-pepe": macLeod("Peppy Pepe", "USUAN1100115"),
} as const satisfies Record<string, AudioCredit>;
export type MusicId = keyof typeof MUSIC;

/**
 * Milliseconds, as `tools/audio/build.ts` reports them. Every player's schedule
 * comes from these; `tools/ci/music-lengths.test.ts` compares them with the files.
 */
export const MUSIC_LENGTHS: Record<MusicId, number> = {
  "local-forecast-elevator": 188_753,
  "bossa-antigua": 280_870,
  "lobby-time": 188_233,
  "bassa-island": 122_644,
  "plain-loafer": 85_478,
  "peppy-pepe": 157_413,
};

export const SOUNDS = {
  dice: kenney("die-throw-2 (Casino Audio)", "casino-audio"),
  "step-1": kenney("impactWood_light_000 (Impact Sounds)", "impact-sounds"),
  "step-2": kenney("impactWood_light_001 (Impact Sounds)", "impact-sounds"),
  "step-3": kenney("impactWood_light_002 (Impact Sounds)", "impact-sounds"),
  buy: freesound("Cash Register Fake.wav", "CapsLok", 184438),
  build: freesound("hammer pounding on wood.wav", "Ryujin95", 394891),
  sell: freesound("banknote-counter.wav", "madvedj", 178097),
  rent: freesound("Coins", "Mateusz_Chenc", 512216),
  // Made by its author from freesound.org/s/320006 (DisasterServices), CC0 too.
  salary: freesound("slot machine payout.wav", "jack126guy", 361346),
  island: {
    title: "Splash, Big #1",
    author: "Joseph Sardin",
    source: "https://bigsoundbank.com/splash-big-1-s1519.html",
    license: "CC0 1.0",
  },
  travel: freesound("airliner_approach_2.aif", "Heigh-hoo", 51491),
  championship: freesound("metal whistle.wav", "strongbot", 568995),
  turn: freesound("Service Bell ringing (Angry)", "EpicWizard", 325193),
  victory: freesound("cheering and clapping crowd 1", "AlaskaRobotics", 221568),
} as const satisfies Record<string, AudioCredit>;
export type SoundId = keyof typeof SOUNDS;

export const SOUND_IDS = Object.keys(SOUNDS) as SoundId[];

/** A second recording that opens a sound, mixed into the same file. */
export const OPENINGS: { readonly [id in SoundId]?: AudioCredit } = {
  travel: freesound("Airplane Cabin Chime", "Qvantor", 879806),
};
/** Every recording heard in a sound, in the order they are heard. */
export const recordingsOf = (id: SoundId): AudioCredit[] => {
  const opening = OPENINGS[id];
  return opening ? [opening, SOUNDS[id]] : [SOUNDS[id]];
};

export const audioUrl = (id: MusicId | SoundId) =>
  `/assets/audio/${id in MUSIC ? "music-" : ""}${id}.webm`;
