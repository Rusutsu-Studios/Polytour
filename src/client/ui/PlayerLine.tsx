import { animate } from "motion/react";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import type {
  GameConfig,
  PlayerState,
  PublicState,
  Seat,
} from "../../shared/engine/index.js";
import { decisionWindow, netWorth } from "../../shared/engine/index.js";
import type { LobbyState } from "../../shared/protocol/index.js";
import { useDirector } from "../director/director.js";
import { translate as t } from "../i18n.js";
import { fullMoney, money, PLAYER_COLORS } from "./board-display.js";
import { botDifficultyName } from "./bot-display.js";
import { cardName } from "./chance-display.js";
import HeldCardHand from "./HeldCardHand.js";
import PlayerAvatar from "./PlayerAvatar.js";
import "./PlayerLine.css";

const CHANGE_SHOWN_MS = 2600;

function MoneyCounter({ value }: { value: number }) {
  const [display, setDisplay] = useState(value);
  const previous = useRef(value);
  const { reducedMotion } = useDirector();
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
  return <>{fullMoney(display)}</>;
}

/** What the last payment changed, beside the balance for a moment. */
function CashChange({ cash }: { cash: number }) {
  const previous = useRef(cash);
  const [change, setChange] = useState(0);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const difference = cash - previous.current;
    previous.current = cash;
    if (difference === 0) return;
    setChange(difference);
    setShown(true);
    const timer = setTimeout(() => setShown(false), CHANGE_SHOWN_MS);
    return () => clearTimeout(timer);
  }, [cash]);
  return (
    <span
      className="cash-change"
      data-shown={shown}
      data-gain={change > 0}
      aria-hidden="true"
    >
      <span>
        {change !== 0 && `${change > 0 ? "+" : "-"}${money(Math.abs(change))}`}
      </span>
    </span>
  );
}

// The deciding player's remaining time, as a line along the base of their cell.
// The engine's deadline also holds the animations that open the decision, so
// the line waits at full until the player's own window starts, then drains in
// real time. CSS runs the drain: no per-second re-render, and it stays smooth.
function TurnTimer({
  pending,
  config,
  pausedAt,
}: {
  pending: PublicState["pending"];
  config: GameConfig;
  pausedAt: number | null;
}) {
  const startedAt = useRef(pausedAt ?? Date.now());
  if (!pending) return <div className="player-timer" aria-hidden="true" />;
  const windowMs = decisionWindow(config, pending.kind);
  const delay = pending.deadline - windowMs - startedAt.current;
  return (
    <div className="player-timer" aria-hidden="true">
      <span
        className="player-timer-fill"
        style={
          {
            "--timer-window": `${windowMs}ms`,
            "--timer-delay": `${delay}ms`,
            animationPlayState: pausedAt !== null ? "paused" : "running",
          } as CSSProperties
        }
      />
    </div>
  );
}

/** Who sits here, in one quiet word: you, a bot, someone away. */
function presenceLabel(
  player: PlayerState,
  game: PublicState,
  own: Seat | null,
  mySeats: readonly Seat[],
  online: boolean,
) {
  if (player.seat === own) return t("Vous", "You");
  if (player.bankrupt) return t("Faillite", "Bankrupt");
  if (mySeats.includes(player.seat)) return t("Ce PC", "This PC");
  if (player.control === "bot")
    return `Bot · ${botDifficultyName(player.botDifficulty ?? game.config.botDifficulty)}`;
  return online ? null : t("Absent", "Away");
}

/** One line of players on top of the board; the active cell opens up. */
export default function PlayerLine({
  game,
  lobby,
  own,
  mySeats,
  pausedAt,
}: {
  game: PublicState;
  lobby: LobbyState | null;
  own: Seat | null;
  /** Seats played on this screen: its own, then the local players. */
  mySeats: readonly Seat[];
  pausedAt: number | null;
}) {
  const decidingSeat = game.pending?.seat ?? game.activeSeat;
  return (
    <section
      className="player-roster"
      data-players={game.players.length}
      aria-label={t("Joueurs de la partie", "Players")}
    >
      {game.players.map((player) => {
        const active = decidingSeat === player.seat && game.status === "active";
        const presence = presenceLabel(
          player,
          game,
          own,
          mySeats,
          lobby?.seats.find((entry) => entry.seat === player.seat)?.online ??
            false,
        );
        const cards = player.heldCards.length;
        const lots = player.properties.length;
        return (
          <article
            key={player.seat}
            data-seat={player.seat}
            className={`player-card ${active ? "active" : ""} ${player.bankrupt ? "bankrupt" : ""}`}
            style={
              { "--player-color": PLAYER_COLORS[player.seat] } as CSSProperties
            }
          >
            <PlayerAvatar seat={player.seat} />
            <div className="player-card-body">
              <div className="player-name-row">
                <strong title={player.name}>{player.name}</strong>
                {presence && <span>{presence}</span>}
              </div>
              <div className="player-figures">
                <div
                  className="player-cash"
                  title={t(
                    `Fortune ${money(netWorth(game, player.seat))} · ${lots} propriété${lots > 1 ? "s" : ""}`,
                    `Net worth ${money(netWorth(game, player.seat))} · ${lots} ${lots === 1 ? "property" : "properties"}`,
                  )}
                >
                  <MoneyCounter value={player.cash} />
                </div>
                <CashChange cash={player.cash} />
                {cards > 0 && (
                  <>
                    <HeldCardHand
                      cards={player.heldCards}
                      config={game.config}
                    />
                    <span
                      className="player-held-cards"
                      role="img"
                      title={player.heldCards.map(cardName).join(" · ")}
                      aria-label={t(
                        `${cards} carte${cards > 1 ? "s" : ""}`,
                        `${cards} card${cards === 1 ? "" : "s"}`,
                      )}
                    >
                      ×{cards}
                    </span>
                  </>
                )}
              </div>
            </div>
            <div className="player-status" aria-hidden="true">
              <span>
                {mySeats.includes(player.seat)
                  ? t("À vous de jouer", "Your turn")
                  : game.pending && game.pending.kind !== "roll"
                    ? t("réfléchit…", "is thinking…")
                    : t("joue…", "is playing…")}
              </span>
            </div>
            <TurnTimer
              // A new decision restarts the line, even for the same seat.
              key={active ? game.pending?.deadline : "idle"}
              pending={active ? game.pending : null}
              config={game.config}
              pausedAt={pausedAt}
            />
          </article>
        );
      })}
    </section>
  );
}
