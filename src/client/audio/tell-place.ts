import { MUSIC_LATE_LIMIT } from "../../shared/protocol/index.js";
import type { MusicPlace, Steps } from "../net/in-step.js";

/**
 * Some televisions move the place of a piece on in steps: the least late of a few
 * readings is right, and they have to last longer than such a step.
 */
const READINGS = 8;
const READ_EVERY = 40;
/** A piece that has just started, or stalls, moves: two measures have to agree. */
const AGREE = 25;
/**
 * Milliseconds. Two sounds this close are heard as one: that is not news. After
 * a first correction of the same piece it takes twice as much each time, or a
 * television whose place cannot be read exactly would move the phones all along.
 */
const NEWS = 30;
/** How often a new piece is looked for, and how many looks a measure is good for. */
const LOOK_EVERY = 500;
const LOOKS = 6;

/**
 * A television starts a piece late, by another delay each time, and then leaves it
 * there: moving it would cost a silence. So the phones in front of it move theirs.
 * This only reads where the music is, while a phone is there, and tells them when
 * that is not what they expect: a piece is on time until the television says so.
 *
 * What it reads is the clock of the player. How long the television, or a soundbar,
 * takes from there to its loudspeakers is something no page can know.
 */
export function tellPlace({
  place,
  step,
  after,
}: {
  /** The piece this television plays, or null while none is heard. */
  place: () => MusicPlace | null;
  step: Pick<Steps, "getSnapshot" | "subscribe" | "tell">;
  after: (delay: number, callback: () => void) => () => void;
}): () => void {
  let cancel: (() => void) | null = null;
  let startsAt: number | null = null;
  let readings: number[] = [];
  let before: number | null = null;
  let rest = 0;
  let news = NEWS;
  /** What the phones know. A new one, or a new connection, knows nothing. */
  let told: MusicPlace | null = null;

  /** Milliseconds until the next look. */
  const look = (): number => {
    const now = place();
    if (now === null || now.startsAt !== startsAt) {
      startsAt = now?.startsAt ?? null;
      readings = [];
      before = null;
      rest = 0;
      news = NEWS;
    }
    if (now === null) return LOOK_EVERY;
    if (rest > 0) {
      rest -= 1;
      return LOOK_EVERY;
    }
    readings.push(now.late);
    if (readings.length < READINGS) return READ_EVERY;
    const least = Math.min(...readings);
    readings = [];
    const last = before;
    before = least;
    if (last === null || Math.abs(least - last) > AGREE) return READ_EVERY;
    const late = Math.min(least, last);
    const known = told && (told.startsAt === now.startsAt ? told.late : 0);
    if (
      (known === null || Math.abs(late - known) > news) &&
      Math.abs(late) <= MUSIC_LATE_LIMIT
    ) {
      if (told?.startsAt === now.startsAt) news *= 2;
      told = { startsAt: now.startsAt, late };
      step.tell({ type: "music", ...told });
    }
    rest = LOOKS;
    return LOOK_EVERY;
  };
  const go = () => {
    cancel = after(look(), go);
  };
  const stop = () => {
    cancel?.();
    cancel = null;
  };
  const follow = () => {
    const { kept } = step.getSnapshot();
    if (kept === (cancel !== null)) return;
    if (!kept) return stop();
    told = null;
    startsAt = null;
    go();
  };
  follow();
  const unsubscribe = step.subscribe(follow);
  return () => {
    unsubscribe();
    stop();
  };
}
