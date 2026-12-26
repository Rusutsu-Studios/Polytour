import { AnimatePresence, animate, motion } from "motion/react";
import type { CSSProperties } from "react";
import { useEffect, useRef, useState } from "react";
import { ECONOMY } from "../../shared/board/index.js";
import type {
  PlayerState,
  PublicState,
  Seat,
} from "../../shared/engine/index.js";
import { netWorth } from "../../shared/engine/index.js";
import { useDirector } from "../director/director.js";
import { translate as t } from "../i18n.js";
import { deviceWords, usePhoneScreen } from "../phone-screen.js";
import {
  fullMoney,
  money,
  playerStyle,
  roundMoney,
  shortMoney,
} from "./board-display.js";
import { botDifficultyName } from "./bot-display.js";
import CoinIcon from "./CoinIcon.js";
import { cardName } from "./chance-display.js";
import Digits from "./Digits.js";
import HeldCardHand from "./HeldCardHand.js";
import Icon from "./Icon.js";
import type { Mood } from "./PawnPortrait.js";
import PlayerAvatar from "./PlayerAvatar.js";
import PlayerSheet from "./PlayerSheet.js";
import TurnRing from "./TurnRing.js";
import { cardPlace } from "./table.js";
import { useLeaving } from "./useLeaving.js";
import type { MoneyMoves } from "./useMoneyMoves.js";
import "./PriceLabel.css";
import "./PlayerHud.css";

/** Where a player stands on every screen: their own set and their news. */
export function seatCorner(seat: Seat, seats: readonly Seat[]) {
  const { side, edge, rank } = cardPlace(seat, seats);
  return { corner: `${edge}-${side}`, rank } as const;
}

/** Two words over the active player: what everybody is waiting for. */
export function turnLabel(pending: PublicState["pending"], mine: boolean) {
  if (mine) return t("À vous !", "Your turn!");
  switch (pending?.kind) {
    case undefined:
      return t("Joue", "Playing");
    case "roll":
      return t("Lance les dés", "Rolling");
    case "island":
      return t("Sur l’île", "On the island");
    case "travel":
      return t("Voyage", "Travelling");
    case "buy":
      return t("Achète ?", "Buying?");
    case "build":
      return t("Construit ?", "Building?");
    case "buyout":
      return t("Rachète ?", "Buying out?");
    case "rent-card":
      return t("Doit un loyer", "Owes rent");
    case "host":
      return t("Choisit", "Choosing");
    case "card-target":
      return t("Joue une carte", "Plays a card");
    case "sell":
      return t("Vend", "Selling");
  }
}

/** The count fits inside the 650 ms the bills take to fly. */
const COUNT_SECONDS = 0.45;
/** How long an amount stays beside its medallion. */
const TAG_MS = 1500;

export function MoneyCounter({
  value,
  playbackRate,
  text = fullMoney,
}: {
  value: number;
  playbackRate: number;
  text?: (value: number) => string;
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
      <Digits text={text(display)} />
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
  seats,
  active,
  own,
  shared,
  onDevice,
  online,
  gone,
  swap,
  swapOpen,
  onSwap,
  spotlit,
  onSpotlight,
  onPinSpotlight,
  pausedAt,
  moves,
}: {
  player: PlayerState;
  game: PublicState;
  /** Everyone at the table: two players may share a corner. */
  seats: readonly Seat[];
  /** This player decides now. */
  active: boolean;
  /** The seat this browser joined with. */
  own: boolean;
  /** Several players use this screen: "You" would name only one of them. */
  shared: boolean;
  /** Played on this screen: your seat and the local players sharing it. */
  onDevice: boolean;
  online: boolean;
  /** A bot plays for this person, who has been away for too long. */
  gone: boolean;
  /** The leader can give this place to somebody: an absent person's or a bot's. */
  swap: "absent" | "bot" | null;
  swapOpen: boolean;
  onSwap: (button: HTMLButtonElement) => void;
  /** Their spaces stay lit on the board until this is pressed again. */
  spotlit: boolean;
  /** The pointer or the keyboard comes to the house, or leaves it. */
  onSpotlight: (seat: Seat, inside: boolean) => void;
  onPinSpotlight: (seat: Seat) => void;
  pausedAt: number | null;
  /** The money the current event moves. */
  moves: MoneyMoves;
}) {
  const cash = moves.cash.get(player.seat) ?? player.cash;
  const tag = useMoneyTag(cash, moves);
  const held = player.heldCards.length;
  const { corner, rank } = seatCorner(player.seat, seats);
  const crowded = seats.length > ECONOMY.standardPlayers;
  const botLabel = `Bot · ${botDifficultyName(player.botDifficulty ?? game.config.botDifficulty)}`;
  const you = own && !shared;
  // On a phone the others are small pieces: their fortunes are rounded, and the
  // rest of the set opens on a sheet.
  const phone = usePhoneScreen();
  const cashText = phone && !own ? shortMoney : fullMoney;
  const [sheet, setSheet] = useState(false);
  // Turned into a tablet's or a desktop's window, the whole set is back.
  if (sheet && !phone) setSheet(false);
  const offline = player.control === "human" && !onDevice && !online;
  const status = you
    ? t("Vous", "You")
    : player.bankrupt
      ? t("Faillite", "Bankrupt")
      : onDevice
        ? deviceWords(t("Ce PC", "This PC"))
        : player.control === "bot"
          ? crowded
            ? "Bot"
            : botLabel
          : gone
            ? t("Absent", "Away")
            : offline
              ? t("Hors ligne", "Offline")
              : null;
  const mood: Mood = player.bankrupt
    ? "out"
    : gone || offline
      ? "away"
      : player.cash < 0
        ? "sad"
        : "calm";
  const worth = netWorth(game, player.seat);
  const owned = player.properties.length;
  const lots = t(
    `${owned} propriété${owned > 1 ? "s" : ""}`,
    `${owned} ${owned === 1 ? "property" : "properties"}`,
  );
  const lotsContent = (
    <>
      <Icon name="build" size={17} />
      {owned}
    </>
  );
  // Two medallions share a corner at a big table: the label follows the name of
  // its player, so it can only belong to them and nothing under it moves.
  const turn = active && (
    <span
      className="player-turn"
      data-yours={onDevice || undefined}
      aria-hidden="true"
    >
      {turnLabel(game.pending, onDevice)}
    </span>
  );
  return (
    <article
      data-seat={player.seat}
      data-corner={corner}
      data-rank={rank}
      data-own={own || undefined}
      data-absent={gone || undefined}
      className={`player-card ${active ? "active" : ""} ${player.bankrupt ? "bankrupt" : ""}`}
      style={{ ...playerStyle(player.seat), "--stack": rank } as CSSProperties}
    >
      <div className="player-medallion">
        <TurnRing
          // A new decision restarts the clock, even for the same seat.
          key={active ? game.pending?.deadline : "idle"}
          pending={active ? game.pending : null}
          config={game.config}
          pausedAt={pausedAt}
        />
        <PlayerAvatar seat={player.seat} mood={mood} />
        {!player.bankrupt && (
          <span
            className="player-worth"
            role="img"
            aria-label={t(
              `Fortune : ${roundMoney(worth)}`,
              `Net worth: ${roundMoney(worth)}`,
            )}
            title={t(
              `Fortune : ${fullMoney(worth)} (argent et propriétés)`,
              `Net worth: ${fullMoney(worth)} (cash and properties)`,
            )}
          >
            {roundMoney(worth)}
          </span>
        )}
        {!crowded && turn}
      </div>
      <div className="player-card-body">
        <div className="player-head">
          <strong className="player-name" title={player.name}>
            {player.name}
          </strong>
          {crowded &&
            (turn ||
              (gone && (
                <span className="player-turn player-away">
                  {t("Absent", "Away")}
                </span>
              )))}
        </div>
        <div
          className="player-cash"
          style={{ "--glyphs": cashText(cash).length } as CSSProperties}
          title={t(
            `Fortune ${money(worth)} · ${lots}`,
            `Net worth ${money(worth)} · ${lots}`,
          )}
        >
          <CoinIcon />
          <MoneyCounter
            value={cash}
            playbackRate={moves.playbackRate}
            text={cashText}
          />
        </div>
        <div className="player-tags">
          {!player.bankrupt &&
            (owned === 0 ? (
              <span
                className="player-lots"
                role="img"
                aria-label={lots}
                title={lots}
              >
                {lotsContent}
              </span>
            ) : (
              <button
                type="button"
                className="player-lots"
                aria-pressed={spotlit}
                aria-label={
                  you
                    ? t(
                        `${lots} : les voir sur le plateau`,
                        `${lots}: show them on the board`,
                      )
                    : t(
                        `${lots} de ${player.name} : les voir sur le plateau`,
                        `${lots} of ${player.name}: show them on the board`,
                      )
                }
                title={lots}
                // A finger has no way to leave: it presses instead.
                onPointerEnter={(event) => {
                  if (event.pointerType === "mouse")
                    onSpotlight(player.seat, true);
                }}
                onPointerLeave={() => onSpotlight(player.seat, false)}
                onFocus={(event) => {
                  if (event.currentTarget.matches(":focus-visible"))
                    onSpotlight(player.seat, true);
                }}
                onBlur={() => onSpotlight(player.seat, false)}
                onClick={() => onPinSpotlight(player.seat)}
              >
                {lotsContent}
              </button>
            ))}
          {swap === "bot" ? (
            <button
              type="button"
              className="bot-swap"
              aria-expanded={swapOpen}
              aria-label={t(
                `${botLabel}. Remplacer ${player.name} par un ami`,
                `${botLabel}. Replace ${player.name} with a friend`,
              )}
              title={t("Remplacer par un ami", "Replace with a friend")}
              onClick={(event) => onSwap(event.currentTarget)}
            >
              {status}
            </button>
          ) : (
            status &&
            !(crowded && gone && !own) && (
              <span
                data-status={
                  you
                    ? "own"
                    : player.bankrupt
                      ? "bankrupt"
                      : gone
                        ? "absent"
                        : player.control
                }
                title={player.control === "bot" ? botLabel : undefined}
              >
                {status}
              </span>
            )
          )}
          {swap === "absent" && (
            <button
              type="button"
              className="bot-swap absent-swap"
              aria-label={t(
                `${player.name} est absent. Remplacer ${player.name}`,
                `${player.name} is away. Replace ${player.name}`,
              )}
              title={t(
                "Donner sa place à quelqu’un d’autre",
                "Give this seat to someone else",
              )}
              onClick={(event) => onSwap(event.currentTarget)}
            >
              {t("Remplacer", "Replace")}
            </button>
          )}
          {held > 0 && (
            <HeldCardHand
              cards={player.heldCards}
              config={game.config}
              below={corner.startsWith("top")}
            />
          )}
          {held > (crowded ? 1 : 0) && (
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
      </div>
      <AnimatePresence>
        {tag && <MoneyTag key={tag.id} amount={tag.amount} />}
      </AnimatePresence>
      {phone && (
        <button
          type="button"
          className="player-open"
          aria-haspopup="dialog"
          aria-label={t(
            `${player.name} : argent, cartes et propriétés`,
            `${player.name}: cash, cards and properties`,
          )}
          onClick={() => setSheet(true)}
        />
      )}
      <AnimatePresence>
        {sheet && (
          <PlayerSheet
            player={player}
            game={game}
            status={status}
            mood={mood}
            onShow={
              spotlit
                ? undefined
                : () => {
                    setSheet(false);
                    onPinSpotlight(player.seat);
                  }
            }
            onClose={() => setSheet(false)}
          >
            {swap && (
              <button
                type="button"
                className="button secondary"
                onClick={(event) => {
                  setSheet(false);
                  onSwap(event.currentTarget);
                }}
              >
                <Icon name="people" size={20} />
                {swap === "absent"
                  ? t("Donner sa place", "Give this seat away")
                  : t("Remplacer par un ami", "Replace with a friend")}
              </button>
            )}
          </PlayerSheet>
        )}
      </AnimatePresence>
    </article>
  );
}
