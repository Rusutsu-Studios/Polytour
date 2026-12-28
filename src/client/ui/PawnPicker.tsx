import { useEffect, useRef } from "react";
import { PAWNS, type PawnId } from "../../shared/board/index.js";
import type { Seat } from "../../shared/engine/index.js";
import { en, ofName, useLocale } from "../i18n.js";
import ActionButton from "./ActionButton.js";
import { pawnName, playerStyle } from "./board-display.js";
import Icon from "./Icon.js";
import PlayerAvatar from "./PlayerAvatar.js";
import "./PawnPicker.css";

/** Every figurine in the player's own colour; one click takes it. */
export default function PawnPicker({
  seat,
  name,
  pawn,
  taken,
  disabled,
  pending,
  onChoose,
  onClose,
}: {
  seat: Seat;
  /** Set for a player sharing this screen or a bot, so nobody dresses the wrong one. */
  name?: string;
  pawn: PawnId;
  /** Figurines other people hold, and who. Bots give theirs up. */
  taken: ReadonlyMap<PawnId, string>;
  disabled: boolean;
  pending: boolean;
  onChoose: (pawn: PawnId) => void;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    const before = document.activeElement;
    element?.showModal();
    element
      ?.querySelector<HTMLElement>('.pawn-choice[aria-pressed="true"]')
      ?.focus();
    return () => {
      element?.close();
      if (before instanceof HTMLElement && before.isConnected) before.focus();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      className="pawn-picker"
      aria-labelledby="pawn-picker-title"
      style={playerStyle(seat)}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // A click on the backdrop reaches the dialog element itself.
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") event.stopPropagation();
      }}
    >
      <div className="pawn-picker-body">
        <header>
          <h2 id="pawn-picker-title">
            {name
              ? t(`Le pion ${ofName(name)}`, en`${name}’s pawn`)
              : t("Choisissez votre pion", "Choose your pawn")}
          </h2>
          <button
            type="button"
            className="icon-button"
            aria-label={t("Fermer le choix du pion", "Close pawn choice")}
            onClick={onClose}
          >
            <Icon name="close" size={20} />
          </button>
        </header>
        <ul>
          {PAWNS.map((id) => {
            const holder = taken.get(id);
            return (
              <li key={id}>
                <ActionButton
                  type="button"
                  className="pawn-choice"
                  aria-pressed={id === pawn}
                  disabled={disabled || holder !== undefined}
                  waiting={pending}
                  disabledReason={
                    holder !== undefined
                      ? t(
                          `${holder} a déjà ce pion.`,
                          en`${holder} already has this pawn.`,
                        )
                      : t(
                          "En attente de la connexion au serveur.",
                          "Waiting for the server connection.",
                        )
                  }
                  onClick={() => {
                    if (id !== pawn) onChoose(id);
                    onClose();
                  }}
                >
                  <PlayerAvatar seat={seat} pawn={id} />
                  <span className="pawn-choice-name">{pawnName(id)}</span>
                  {holder !== undefined && (
                    <span className="pawn-choice-holder">{holder}</span>
                  )}
                </ActionButton>
              </li>
            );
          })}
        </ul>
      </div>
    </dialog>
  );
}
