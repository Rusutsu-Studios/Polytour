import type { PublicState, Seat } from "../../shared/engine/index.js";
import type { LobbyState } from "../../shared/protocol/index.js";
import { translate as t } from "../i18n.js";

/** Another device of this player is in the room: leaving puts this one away. */
export const hasOtherDevice = (
  lobby: LobbyState | null,
  own: Seat | null,
): boolean =>
  (lobby?.seats.find((entry) => entry.seat === own)?.devices ?? 1) > 1;

/** What happens to the match, and to their place, when this device leaves it. */
export function leaveNote(
  players: PublicState["players"],
  mySeats: readonly Seat[],
  otherDevice: boolean,
): string {
  if (!mySeats.length)
    return t(
      "Vous reviendrez à l’accueil. La partie continuera pour les autres joueurs.",
      "You will return to the home screen. The game will continue for the other players.",
    );
  if (otherDevice)
    return t(
      "Vous gardez votre place sur votre autre appareil. Vous pourrez aussi la reprendre ici, depuis l’accueil.",
      "You keep your seat on your other device. You can also take it back here, from the home screen.",
    );
  const people = players.filter(
    (player) => player.control === "human" && !player.bankrupt,
  );
  // Without this device, nobody is left to play and the room pauses.
  const last =
    people.length > 0 && people.every(({ seat }) => mySeats.includes(seat));
  return last
    ? t(
        "La partie vous attendra en pause pendant 7 jours. Vous pourrez la reprendre depuis l’accueil.",
        "The game will wait for you, paused, for 7 days. You can resume it from the home screen.",
      )
    : t(
        "La partie continuera sans vous. Tant que votre place est libre, vous pourrez la reprendre depuis l’accueil.",
        "The game will go on without you. While your seat is free, you can take it back from the home screen.",
      );
}
