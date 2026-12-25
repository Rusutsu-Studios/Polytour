import { useState } from "react";
import { besideTvUrl } from "../../display.js";
import { translate as t } from "../../i18n.js";
import HoldToShow from "../HoldToShow.js";
import Icon from "../Icon.js";
import QrCode from "../QrCode.js";
import "./JoinTicket.css";

/**
 * How to come to this table: a code to scan and, for who has no camera, the
 * address and the six characters. While the picture is streamed, they only show
 * for as long as somebody holds the button. A locked room shows them like any
 * other: its leader accepts each person who uses them.
 */
export default function JoinTicket({
  code,
  streamer,
  small = false,
}: {
  code: string;
  streamer: boolean;
  small?: boolean;
}) {
  const [held, setHeld] = useState(false);
  const hidden = streamer && !held;
  return (
    <div
      className="join-ticket"
      data-small={small || undefined}
      data-streamer={streamer || undefined}
    >
      <h2>{t("Rejoignez la table", "Join the table")}</h2>
      <div className="join-ticket-body">
        <div className="join-ticket-code" data-hidden={hidden || undefined}>
          {hidden ? (
            <Icon name="camera" size={small ? 84 : 130} />
          ) : (
            <QrCode
              value={besideTvUrl(window.location.origin, code)}
              label={t(
                "Code à scanner avec un téléphone pour rejoindre la salle",
                "Code to scan with a phone to join the room",
              )}
            />
          )}
        </div>
        <p>
          {t("Ou tapez ce code sur", "Or type this code at")}{" "}
          <b
            className="join-ticket-address"
            data-long={window.location.host.length > 22 || undefined}
          >
            {window.location.host}
          </b>
        </p>
        <strong className="join-ticket-room">
          {hidden ? <span aria-hidden="true">••••••</span> : code}
        </strong>
        {streamer && <HoldToShow held={held} onHeld={setHeld} />}
      </div>
    </div>
  );
}
