import type {
  GameEvent,
  PublicState,
  Seat,
} from "../../../shared/engine/index.js";
import { translate as t, useLocale } from "../../i18n.js";
import type { useRoom } from "../../net/room.js";
import { playerStyle, tileName } from "../board-display.js";
import { eventText } from "../game-log.js";
import PlayerAvatar from "../PlayerAvatar.js";
import { turnLabel } from "../PlayerHud.js";

/** Nothing to answer: whose turn it is, and what they are thinking about. */
export default function ControllerWatch({
  state,
  pending,
  hidden,
  mySeats,
  considering,
}: {
  state: PublicState;
  /** What another player has to answer now. */
  pending: PublicState["pending"];
  /** The television is still telling something: nobody plays yet. */
  hidden: boolean;
  mySeats: readonly Seat[];
  considering: ReturnType<typeof useRoom>["considering"];
}) {
  useLocale();
  const seat = pending?.seat ?? (hidden ? null : state.activeSeat);
  const player = state.players.find((each) => each.seat === seat);
  if (seat === null || !player)
    return (
      <section className="ctl-story" data-quiet="true" role="status">
        <div className="ctl-story-art">
          {mySeats[0] !== undefined && <PlayerAvatar seat={mySeats[0]} />}
        </div>
        <h2>{t("Regardez le plateau", "Watch the board")}</h2>
      </section>
    );
  const tile = considering?.seat === seat ? considering.tile : null;
  const waits = mySeats.includes(seat);
  return (
    <section
      className="ctl-story"
      data-quiet="true"
      style={playerStyle(seat)}
      role="status"
    >
      <div className="ctl-story-art">
        <PlayerAvatar seat={seat} />
      </div>
      <h2>
        {waits
          ? t("Un instant…", "One moment…")
          : t(`${player.name} joue`, `${player.name} is playing`)}
      </h2>
      {!waits && (
        <p>
          {tile === null
            ? thought(pending, state)
            : t(
                `Regarde ${tileName(tile, state.config)}`,
                `Looking at ${tileName(tile, state.config)}`,
              )}
        </p>
      )}
    </section>
  );
}

/** What a player hesitates about, with the name of the city when there is one. */
function thought(pending: PublicState["pending"], state: PublicState): string {
  const city =
    pending && "tile" in pending ? tileName(pending.tile, state.config) : "";
  switch (pending?.kind) {
    case "buy":
      return t(`Achète ${city} ?`, `Buying ${city}?`);
    case "build":
      return t(`Construit à ${city} ?`, `Building in ${city}?`);
    case "buyout":
      return t(`Rachète ${city} ?`, `Buying out ${city}?`);
    default:
      return turnLabel(pending, false);
  }
}

/** Lines enough for the last turn; the board has the whole log. */
const LINES = 6;

/** What the television has just told, for someone who looked away. */
export function Recent({
  state,
  events,
}: {
  state: PublicState;
  events: readonly GameEvent[];
}) {
  useLocale();
  const lines = events
    .map((event, index) => ({ key: index, text: eventText(event, state) }))
    .filter(({ text }) => text !== null)
    .slice(-LINES)
    .reverse();
  if (lines.length === 0) return null;
  return (
    <section className="ctl-recent" aria-labelledby="ctl-recent-title">
      <h3 id="ctl-recent-title">
        {t("Ce qui vient de se passer", "What just happened")}
      </h3>
      <ol>
        {lines.map(({ key, text }) => (
          <li key={key}>{text}</li>
        ))}
      </ol>
    </section>
  );
}
