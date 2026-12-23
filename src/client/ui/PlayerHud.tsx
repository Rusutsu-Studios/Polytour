import { animate } from "motion/react";
import type { CSSProperties } from "react";
import { useEffect, useRef, useState } from "react";
import type { PlayerState, PublicState } from "../../shared/engine/index.js";
import { netWorth } from "../../shared/engine/index.js";
import { useDirector } from "../director/director.js";
import { translate as t } from "../i18n.js";
import { fullMoney, money, PLAYER_COLORS } from "./board-display.js";
import { botDifficultyName } from "./bot-display.js";
import CoinIcon from "./CoinIcon.js";
import { cardName } from "./chance-display.js";
import Digits from "./Digits.js";
import HeldCardHand from "./HeldCardHand.js";
import PlayerAvatar from "./PlayerAvatar.js";
import TurnRing from "./TurnRing.js";
import "./PlayerHud.css";

/** Screen corners in turn order, clockwise from your own; more seats stack. */
const CORNERS = [
  "bottom-left",
  "top-left",
  "top-right",
  "bottom-right",
] as const;

function MoneyCounter({ value }: { value: number }) {
  const [display, setDisplay] = useState(value);
  const previous = useRef(value);
  const { reducedMotion } = useDirector();
  const change = value - display;
  useEffect(() => {
    if (reducedMotion) {
      setDisplay(value);
      previous.current = value;
      return;
    }
    const controls = animate(previous.current, value, {
      duration: 0.45,
      ease: "easeOut",
      onUpdate: (amount) => setDisplay(Math.round(amount)),
    });
    previous.current = value;
    return () => controls.stop();
  }, [value, reducedMotion]);
  return (
    <span
      className="player-money"
      data-change={change > 0 ? "gain" : change < 0 ? "loss" : undefined}
      data-debt={display < 0 || undefined}
    >
      <Digits text={fullMoney(display)} />
    </span>
  );
}

export default function PlayerHud({
  player,
  game,
  active,
  own,
  onDevice,
  online,
  pausedAt,
}: {
  player: PlayerState;
  game: PublicState;
  /** This player decides now. */
  active: boolean;
  /** The seat this browser joined with. */
  own: boolean;
  /** Played on this screen: your seat and the local players sharing it. */
  onDevice: boolean;
  online: boolean;
  pausedAt: number | null;
}) {
  const held = player.heldCards.length;
  const corner = CORNERS[player.seat % CORNERS.length] ?? CORNERS[0];
  const status = own
    ? t("Vous", "You")
    : player.bankrupt
      ? t("Faillite", "Bankrupt")
      : onDevice
        ? t("Ce PC", "This PC")
        : player.control === "bot"
          ? `Bot · ${botDifficultyName(player.botDifficulty ?? game.config.botDifficulty)}`
          : online
            ? null
            : t("Absent", "Away");
  return (
    <article
      data-seat={player.seat}
      data-corner={corner}
      data-own={own || undefined}
      className={`player-card ${active ? "active" : ""} ${player.bankrupt ? "bankrupt" : ""}`}
      style={
        {
          "--player-color": PLAYER_COLORS[player.seat],
          "--stack": Math.floor(player.seat / CORNERS.length),
        } as CSSProperties
      }
    >
      <div className="player-medallion">
        <TurnRing
          // A new decision restarts the clock, even for the same seat.
          key={active ? game.pending?.deadline : "idle"}
          pending={active ? game.pending : null}
          config={game.config}
          pausedAt={pausedAt}
        />
        <PlayerAvatar
          seat={player.seat}
          mood={player.bankrupt ? "dizzy" : player.cash < 0 ? "sad" : "calm"}
        />
        {active && (
          <span
            className="player-turn"
            data-yours={onDevice || undefined}
            aria-hidden="true"
          >
            {onDevice ? (
              t("À vous !", "Your turn!")
            ) : (
              <>
                <i />
                <i />
                <i />
              </>
            )}
          </span>
        )}
      </div>
      <div className="player-card-body">
        <div className="player-name-row">
          <strong title={player.name}>{player.name}</strong>
          {held > 0 && (
            <HeldCardHand
              cards={player.heldCards}
              config={game.config}
              below={corner.startsWith("top")}
            />
          )}
          {status && (
            <span
              data-status={
                player.bankrupt && !own
                  ? "bankrupt"
                  : own
                    ? "own"
                    : player.control
              }
            >
              {status}
            </span>
          )}
        </div>
        <div
          className="player-cash"
          title={t(
            `Fortune ${money(netWorth(game, player.seat))} · ${player.properties.length} propriété${player.properties.length > 1 ? "s" : ""}`,
            `Net worth ${money(netWorth(game, player.seat))} · ${player.properties.length} ${player.properties.length === 1 ? "property" : "properties"}`,
          )}
        >
          <CoinIcon />
          <MoneyCounter value={player.cash} />
        </div>
        {held > 0 && (
          <span
            className="player-held-cards"
            role="img"
            title={player.heldCards.map(cardName).join(" · ")}
            aria-label={t(
              `${held} carte${held > 1 ? "s" : ""}`,
              `${held} card${held === 1 ? "" : "s"}`,
            )}
          >
            ×{held}
          </span>
        )}
      </div>
    </article>
  );
}
