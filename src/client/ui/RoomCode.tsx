import { useState } from "react";
import { useLocale } from "../i18n.js";
import HoldToShow from "./HoldToShow.js";
import "./RoomCode.css";

/** The code of the room; with Streamer on, only while its eye is held down. */
export default function RoomCode({
  code,
  streamer,
}: {
  code: string;
  streamer: boolean;
}) {
  const { t } = useLocale();
  const [held, setHeld] = useState(false);
  const hidden = streamer && !held;
  return (
    <span className="room-code">
      <strong className="room-code-text" data-hidden={hidden || undefined}>
        {hidden ? (
          <>
            <span aria-hidden="true">••••••</span>
            <span className="sr-only">{t("Code masqué", "Code hidden")}</span>
          </>
        ) : (
          code
        )}
      </strong>
      {streamer && <HoldToShow compact held={held} onHeld={setHeld} />}
    </span>
  );
}
