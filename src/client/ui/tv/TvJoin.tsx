import { useEffect, useRef } from "react";
import { en, useLocale } from "../../i18n.js";
import type { useRoom } from "../../net/room.js";
import ActionButton from "../ActionButton.js";
import { atTheDoor } from "../door.js";
import Icon from "../Icon.js";
import JoinTicket from "./JoinTicket.js";
import "./TvJoin.css";

/** Long enough to find a phone and scan, then the board is free again. */
const SHOWN_MS = 120_000;

/** The way to the table, over the edge of the board while someone needs it. */
export default function TvJoin({
  room,
  code,
  streamer,
  leads,
  crowded,
  onClose,
}: {
  room: ReturnType<typeof useRoom>;
  code: string;
  streamer: boolean;
  /** The leader answers from here: the people at the door too. */
  leads: boolean;
  /** Two players share each corner of the picture. */
  crowded: boolean;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const { lobby } = room;
  const asks = leads ? atTheDoor(lobby)[0] : undefined;
  const close = useRef(onClose);
  close.current = onClose;
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    button.current?.focus();
    const timer = setTimeout(() => close.current(), SHOWN_MS);
    const pressed = (event: KeyboardEvent) => {
      if (event.key === "Escape") close.current();
    };
    window.addEventListener("keydown", pressed);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", pressed);
    };
  }, []);
  return (
    <section
      className="tv-join"
      data-crowded={crowded || undefined}
      aria-label={t("Rejoindre la table", "Join the table")}
    >
      <JoinTicket small code={code} streamer={streamer} />
      <div className="tv-join-actions">
        {asks && (
          <div className="tv-join-asks">
            <strong>
              {t(
                `${asks.name} demande à entrer.`,
                en`${asks.name} asks to join.`,
              )}
            </strong>
            <ActionButton
              type="button"
              className="text-button"
              aria-pressed="true"
              disabled={room.connection !== "online"}
              waiting={room.pending}
              onClick={() => room.admit(asks.id)}
            >
              {t("Accepter", "Accept")}
            </ActionButton>
            <ActionButton
              type="button"
              className="text-button"
              disabled={room.connection !== "online"}
              waiting={room.pending}
              onClick={() => room.deny(asks.id)}
            >
              {t("Refuser", "Decline")}
            </ActionButton>
          </div>
        )}
        <button
          ref={button}
          type="button"
          className="text-button"
          onClick={onClose}
        >
          <Icon name="close" size={20} />
          {t("Fermer", "Close")}
        </button>
      </div>
    </section>
  );
}
