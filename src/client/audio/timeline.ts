import { shuffle } from "../../shared/engine/index.js";
import { MUSIC_LENGTHS, type MusicId } from "./catalogue.js";
import { AUDIO_TIMING } from "./mix.js";

/** Where the player is: the home screen and waiting room, or a match. */
export type MusicScene = "lobby" | "game";

export const PLAYLISTS: Record<MusicScene, readonly MusicId[]> = {
  lobby: ["local-forecast-elevator"],
  game: [
    "bossa-antigua",
    "lobby-time",
    "bassa-island",
    "plain-loafer",
    "peppy-pepe",
  ],
};

/** A piece, and the time of the server at which it starts for everybody. */
export type Airing = { id: MusicId; startsAt: number };

/** From the start of a piece to the start of the next, which overlaps its end. */
const turnOf = (id: MusicId) => MUSIC_LENGTHS[id] - AUDIO_TIMING.crossfade;

/** Every piece once in the order of this round, never the same twice running. */
function orderOf(scene: MusicScene, round: number): readonly MusicId[] {
  const drawn = (seed: number) => shuffle(PLAYLISTS[scene], seed).items;
  const order = [...drawn(round)];
  // Swapping the first two leaves the last one, on which the next round relies.
  if (order.length > 2 && order[0] === drawn(round - 1).at(-1))
    order.unshift(...order.splice(1, 1));
  return order;
}

/**
 * What plays at this time, like a radio: the clock alone decides, so everybody
 * hears the same piece at the same moment, in every room and without a message.
 */
export function airingAt(
  scene: MusicScene,
  now: number,
): { current: Airing; next: Airing } {
  const length = PLAYLISTS[scene].reduce((total, id) => total + turnOf(id), 0);
  const round = Math.floor(now / length);
  const airings: Airing[] = [];
  let startsAt = round * length;
  for (const id of [
    ...orderOf(scene, round),
    orderOf(scene, round + 1)[0] as MusicId,
  ]) {
    airings.push({ id, startsAt });
    startsAt += turnOf(id);
  }
  const index = airings.findIndex(({ startsAt }) => startsAt > now);
  return {
    current: airings[index - 1] as Airing,
    next: airings[index] as Airing,
  };
}
