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

export const SOUNDS = {
  dice: kenney("die-throw-2 (Casino Audio)", "casino-audio"),
  "step-1": kenney("impactWood_light_000 (Impact Sounds)", "impact-sounds"),
  "step-2": kenney("impactWood_light_001 (Impact Sounds)", "impact-sounds"),
  "step-3": kenney("impactWood_light_002 (Impact Sounds)", "impact-sounds"),
  buy: freesound("Cash Register Fake.wav", "CapsLok", 184438),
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
  travel: {
    title: "Airplane, Pass #5",
    author: "Dj Lio",
    source: "https://bigsoundbank.com/airplane-pass-5-s3008.html",
    license: "CC0 1.0",
  },
  championship: freesound("metal whistle.wav", "strongbot", 568995),
  turn: freesound("Service Bell ringing (Angry)", "EpicWizard", 325193),
  victory: freesound("cheering and clapping crowd 1", "AlaskaRobotics", 221568),
} as const satisfies Record<string, AudioCredit>;
export type SoundId = keyof typeof SOUNDS;

/**
 * Chosen and mapped to their action, but not built yet: the originals still
 * have to be downloaded by hand. Build one, then take it off this list.
 */
const AWAITED: readonly SoundId[] = [
  "buy",
  "sell",
  "rent",
  "salary",
  "island",
  "travel",
  "championship",
  "turn",
  "victory",
];
/** The sounds that have a file: what the game loads and credits. */
export const BUILT_SOUNDS = (Object.keys(SOUNDS) as SoundId[]).filter(
  (sound) => !AWAITED.includes(sound),
);

export const audioUrl = (id: MusicId | SoundId) =>
  `/assets/audio/${id in MUSIC ? "music-" : ""}${id}.webm`;
