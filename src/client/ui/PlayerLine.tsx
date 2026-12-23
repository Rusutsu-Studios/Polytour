import { animate } from "motion/react";
import {
  type CSSProperties,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import type {
  GameConfig,
  PlayerState,
  PublicState,
  Seat,
} from "../../shared/engine/index.js";
import { decisionWindow, netWorth } from "../../shared/engine/index.js";
import type { LobbyState } from "../../shared/protocol/index.js";
import { director, useDirector } from "../director/director.js";
import { translate as t } from "../i18n.js";
import { fullMoney, money, PLAYER_COLORS } from "./board-display.js";
import { botDifficultyName } from "./bot-display.js";
import { cardName } from "./chance-display.js";
import HeldCardHand from "./HeldCardHand.js";
import PlayerAvatar from "./PlayerAvatar.js";
import "./PlayerLine.css";

const CHANGE_SHOWN_MS = 2600;

/** The last state put on screen as it is, without a story to tell. */
type Snapshot = RefObject<PublicState | null>;

/** After a reconnection a balance is simply right: nobody has just paid. */
function useSnapshot(): Snapshot {
  const snapshot = useRef<PublicState | null>(null);
  useEffect(
    () =>
      director.registerPresenter({
        animate: () => Promise.resolve(),
        cancel: () => {},
        snap: (state) => {
          snapshot.current = state;
        },
      }),
    [],
  );
  return snapshot;
}

function MoneyCounter({
  value,
  game,
  snapshot,
}: {
  value: number;
  game: PublicState;
  snapshot: Snapshot;
}) {
  const [display, setDisplay] = useState(value);
  const previous = useRef(value);
  const latest = useRef(game);
  latest.current = game;
  const { reducedMotion } = useDirector();
  useEffect(() => {
    if (reducedMotion || snapshot.current === latest.current) {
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
  }, [value, reducedMotion, snapshot]);
  return <>{fullMoney(display)}</>;
}

/** What the last payment changed, in place of the kept cards for a moment. */
function CashChange({
  cash,
  game,
  snapshot,
}: {
  cash: number;
  game: PublicState;
  snapshot: Snapshot;
}) {
  const previous = useRef(cash);
  const latest = useRef(game);
  latest.current = game;
  const [change, setChange] = useState(0);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const difference = cash - previous.current;
    previous.current = cash;
    if (difference === 0) return;
    if (snapshot.current === latest.current) {
      setShown(false);
      return;
    }
    setChange(difference);
    setShown(true);
    const timer = setTimeout(() => setShown(false), CHANGE_SHOWN_MS);
    return () => clearTimeout(timer);
  }, [cash, snapshot]);
  return (
    <span
      className="cash-change"
      data-shown={shown}
      data-gain={change > 0}
      aria-hidden="true"
    >
      {change !== 0 && (
        <span className="cash-change-chip">
          <svg viewBox="0 0 10 8" width="9" height="7" aria-hidden="true">
            <path d={change > 0 ? "M5 0l5 8H0Z" : "M5 8 0 0h10Z"} />
          </svg>
          {`${change > 0 ? "+" : "-"}${money(Math.abs(change))}`}
        </span>
      )}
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

/**
 * One line of players on top of the board. Every cell keeps its place and its
 * width: only the highlight travels to whoever plays.
 */
export default function PlayerLine({
  game,
  lobby,
  own,
  mySeats,
  pausedAt,
  startHidden = false,
}: {
  game: PublicState;
  lobby: LobbyState | null;
  own: Seat | null;
  /** Seats played on this screen: its own, then the local players. */
  mySeats: readonly Seat[];
  pausedAt: number | null;
  /** The starter is still a surprise: no cell stands out yet. */
  startHidden?: boolean;
}) {
  const snapshot = useSnapshot();
  const decidingSeat =
    game.status === "active" && !startHidden
      ? (game.pending?.seat ?? game.activeSeat)
      : null;
  const place = game.players.findIndex(
    (player) => player.seat === decidingSeat,
  );
  // The highlight fades where it is; it never slides back to the first cell.
  const lastPlace = useRef(0);
  if (place >= 0) lastPlace.current = place;
  return (
    <section
      className="player-roster"
      data-players={game.players.length}
      style={
        {
          "--players": game.players.length,
          "--place": lastPlace.current,
          "--place-color": PLAYER_COLORS[game.players[lastPlace.current]?.seat],
        } as CSSProperties
      }
      aria-label={t("Joueurs de la partie", "Players")}
    >
      <span
        className="player-highlight"
        data-shown={place >= 0}
        aria-hidden="true"
      />
      {game.players.map((player) => {
        const active = decidingSeat === player.seat;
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
                <div className="player-status" aria-hidden="true">
                  {mySeats.includes(player.seat)
                    ? t("À vous de jouer", "Your turn")
                    : game.pending && game.pending.kind !== "roll"
                      ? t("réfléchit…", "is thinking…")
                      : t("joue…", "is playing…")}
                </div>
              </div>
              <div className="player-figures">
                <div
                  className="player-cash"
                  title={t(
                    `Fortune ${money(netWorth(game, player.seat))} · ${lots} propriété${lots > 1 ? "s" : ""}`,
                    `Net worth ${money(netWorth(game, player.seat))} · ${lots} ${lots === 1 ? "property" : "properties"}`,
                  )}
                >
                  <MoneyCounter
                    value={player.cash}
                    game={game}
                    snapshot={snapshot}
                  />
                </div>
                <CashChange
                  cash={player.cash}
                  game={game}
                  snapshot={snapshot}
                />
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
