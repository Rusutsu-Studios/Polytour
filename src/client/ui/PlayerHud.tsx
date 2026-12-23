import { AnimatePresence, animate, motion } from "motion/react";
import type { CSSProperties } from "react";
import { useEffect, useRef, useState } from "react";
import type {
  PlayerState,
  PublicState,
  Seat,
} from "../../shared/engine/index.js";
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
import { useLeaving } from "./useLeaving.js";
import type { MoneyMoves } from "./useMoneyMoves.js";
import "./PriceLabel.css";
import "./PlayerHud.css";

/** Screen corners in turn order, clockwise from your own; more seats stack. */
const CORNERS = [
  "bottom-left",
  "top-left",
  "top-right",
  "bottom-right",
] as const;
/** Where a player stands on every screen: their own set and their news. */
export function seatCorner(seat: Seat) {
  return CORNERS[seat % CORNERS.length] ?? CORNERS[0];
}

/** The count fits inside the 650 ms the bills take to fly. */
const COUNT_SECONDS = 0.45;
/** How long an amount stays beside its medallion. */
const TAG_MS = 1500;

function MoneyCounter({
  value,
  playbackRate,
}: {
  value: number;
  playbackRate: number;
}) {
  const [display, setDisplay] = useState(value);
  const previous = useRef(value);
  const { reducedMotion } = useDirector();
  const seconds = useRef(COUNT_SECONDS);
  seconds.current = COUNT_SECONDS / playbackRate;
  const change = value - display;
  useEffect(() => {
    if (reducedMotion) {
      setDisplay(value);
      previous.current = value;
      return;
    }
    const controls = animate(previous.current, value, {
      duration: seconds.current,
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

/** What a player just paid or received, hung on their set like a price tag. */
function MoneyTag({ amount }: { amount: number }) {
  const { reducedMotion } = useDirector();
  const tag = useRef<HTMLElement>(null);
  useLeaving(tag);
  const gain = amount > 0;
  return (
    <motion.b
      ref={tag}
      className="money-tag price-tag"
      data-gain={gain}
      aria-hidden="true"
      initial={reducedMotion ? false : { scale: 0.4, y: gain ? 26 : -26 }}
      animate={{ scale: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 520, damping: 20 }}
    >
      {gain ? "+" : "-"} {money(Math.abs(amount))}
    </motion.b>
  );
}

/** The last amount that moved, while it is news. Recovery never replays one. */
function useMoneyTag(cash: number, { quiet, playbackRate }: MoneyMoves) {
  const [tag, setTag] = useState<{ id: number; amount: number } | null>(null);
  const previous = useRef(cash);
  const told = useRef({ quiet, playbackRate });
  told.current = { quiet, playbackRate };
  useEffect(() => {
    if (quiet) setTag(null);
  }, [quiet]);
  useEffect(() => {
    const amount = cash - previous.current;
    previous.current = cash;
    if (!amount || told.current.quiet) {
      setTag(null);
      return;
    }
    setTag((last) => ({ id: (last?.id ?? 0) + 1, amount }));
    const timer = setTimeout(
      () => setTag(null),
      TAG_MS / told.current.playbackRate,
    );
    return () => clearTimeout(timer);
  }, [cash]);
  return tag;
}

export default function PlayerHud({
  player,
  game,
  active,
  own,
  onDevice,
  online,
  pausedAt,
  moves,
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
  /** The money the current event moves. */
  moves: MoneyMoves;
}) {
  const cash = moves.cash.get(player.seat) ?? player.cash;
  const tag = useMoneyTag(cash, moves);
  const held = player.heldCards.length;
  const corner = seatCorner(player.seat);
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
          style={{ "--glyphs": fullMoney(cash).length } as CSSProperties}
          title={t(
            `Fortune ${money(netWorth(game, player.seat))} · ${player.properties.length} propriété${player.properties.length > 1 ? "s" : ""}`,
            `Net worth ${money(netWorth(game, player.seat))} · ${player.properties.length} ${player.properties.length === 1 ? "property" : "properties"}`,
          )}
        >
          <CoinIcon />
          <MoneyCounter value={cash} playbackRate={moves.playbackRate} />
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
      <AnimatePresence>
        {tag && <MoneyTag key={tag.id} amount={tag.amount} />}
      </AnimatePresence>
    </article>
  );
}
