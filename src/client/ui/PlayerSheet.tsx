import { type ReactNode, useRef } from "react";
import { createPortal } from "react-dom";
import type { PlayerState, PublicState } from "../../shared/engine/index.js";
import {
  getProperty,
  netWorth,
  propertyRent,
} from "../../shared/engine/index.js";
import { useLocale } from "../i18n.js";
import {
  fullMoney,
  levelName,
  money,
  playerStyle,
  tileColor,
  tileName,
} from "./board-display.js";
import CardArt from "./CardArt.js";
import { describeChanceCard } from "./chance-display.js";
import Icon from "./Icon.js";
import type { Mood } from "./PawnPortrait.js";
import PlayerAvatar from "./PlayerAvatar.js";
import { useModal } from "./useLeaving.js";
import "./PlayerSheet.css";

/**
 * A player on a phone: their set is only a small piece there, and pressing it
 * opens this sheet with all that a mouse finds by hovering the large one.
 */
export default function PlayerSheet({
  player,
  game,
  status,
  mood,
  children,
  onShow,
  onClose,
}: {
  player: PlayerState;
  game: PublicState;
  /** "You", "Bot", "Away"... */
  status: string | null;
  mood: Mood;
  /** What the leader can do about this player. */
  children?: ReactNode;
  /** Lights their spaces on the board; absent during a choice. */
  onShow?: () => void;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  useModal(dialog);
  const owned = player.properties.length;
  return createPortal(
    // biome-ignore lint/a11y/useKeyWithClickEvents: the backdrop is a shortcut; Escape and the close button cover the keyboard.
    <dialog
      ref={dialog}
      className="player-sheet"
      style={playerStyle(player.seat)}
      aria-labelledby="player-sheet-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="player-sheet-page">
        <header className="player-sheet-head">
          <PlayerAvatar seat={player.seat} mood={mood} />
          <h2 id="player-sheet-title">{player.name}</h2>
          {status && <span className="toy-tag">{status}</span>}
          <button
            type="button"
            className="icon-button"
            aria-label={t("Fermer", "Close")}
            onClick={onClose}
          >
            <Icon name="close" size={20} />
          </button>
        </header>
        <dl className="player-sheet-money">
          <div data-debt={player.cash < 0 || undefined}>
            <dt>{t("Argent", "Cash")}</dt>
            <dd>{fullMoney(player.cash)}</dd>
          </div>
          <div>
            <dt>{t("Fortune", "Net worth")}</dt>
            <dd>{money(netWorth(game, player.seat))}</dd>
          </div>
        </dl>
        {player.heldCards.map((held) => {
          const face = describeChanceCard(held, game.config);
          return (
            <section key={held} className="player-sheet-card">
              <CardArt card={held} />
              <div>
                <strong>{face.title}</strong>
                <p>{face.text}</p>
              </div>
            </section>
          );
        })}
        {!player.bankrupt && (
          <section className="player-sheet-lots">
            <h3>
              {owned === 0
                ? t("Aucune propriété", "No property yet")
                : t(
                    `${owned} propriété${owned > 1 ? "s" : ""}`,
                    `${owned} ${owned === 1 ? "property" : "properties"}`,
                  )}
            </h3>
            {owned > 0 && (
              <ul>
                {player.properties.map((tile) => (
                  <li key={tile}>
                    <i
                      style={{ background: tileColor(tile, game.config) }}
                      aria-hidden="true"
                    />
                    <span>
                      <b>{tileName(tile, game.config)}</b>
                      <small>
                        {levelName(getProperty(game, tile)?.level ?? 0)}
                      </small>
                    </span>
                    <span>
                      <small>{t("Loyer", "Rent")}</small>
                      <b>{money(propertyRent(game, tile))}</b>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
        <div className="player-sheet-actions">
          {owned > 0 && onShow && (
            <button type="button" className="button ink" onClick={onShow}>
              <Icon name="search" size={20} />
              {t("Voir sur le plateau", "Show on the board")}
            </button>
          )}
          {children}
        </div>
      </div>
    </dialog>,
    document.body,
  );
}
