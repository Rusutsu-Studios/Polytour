import { AnimatePresence, animate, motion } from "motion/react";
import type { CSSProperties, ErrorInfo, ReactNode } from "react";
import {
  Component,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  CHANCE_AMOUNTS,
  ECONOMY,
  getBoard,
  type PawnId,
} from "../shared/board/index.js";
import type {
  GameConfig,
  GameEvent,
  PlayerState,
  PublicState,
  Seat,
  WinKind,
} from "../shared/engine/index.js";
import {
  chanceDeck,
  decisionWindow,
  getProperty,
  legalActions,
  netWorth,
  powerCutLaps,
  propertyRefund,
  propertyRent,
  resortFestivals,
} from "../shared/engine/index.js";
import type {
  RandomnessStatus,
  RoomConfig,
  RoomCredentials,
} from "../shared/protocol/index.js";
import {
  nameToSend,
  RoomCodeSchema,
  RoomConfigSchema,
} from "../shared/protocol/index.js";
import { useGameAudio } from "./audio/useGameAudio.js";
import { BOARD_ZOOM } from "./board-view.js";
import { director, useDirector } from "./director/director.js";
import { translate as t, useLocale } from "./i18n.js";
import {
  enterRoom,
  forgetCredentials,
  readCredentials,
  useRoom,
} from "./net/room.js";
import {
  type PingState,
  useCloudflarePing,
} from "./net/use-cloudflare-ping.js";
import { updateSettings, useSettings } from "./settings/store.js";
import {
  GiveSeat,
  LeaderNews,
  type SeatGift,
  SeatGiven,
  StillHere,
  useSignOfLife,
} from "./ui/AbsentPlayers.js";
import ActionButton from "./ui/ActionButton.js";
import {
  isAbsent,
  ReplacePlayers,
  replaceablePlayers,
  type SeatOffer,
  SeatRequests,
  TakeBotSeat,
} from "./ui/BotTakeover.js";
import {
  fullMoney,
  levelName,
  money,
  PLAYER_COLORS,
  PLAYER_TEXTS,
  playerStyle,
  TILE_ICONS,
  tileColor,
  tileName,
  tilePrice,
} from "./ui/board-display.js";
import {
  boardPickActions,
  boardPickKey,
  isBoardPick,
} from "./ui/board-pick.js";
import { botDifficultyName } from "./ui/bot-display.js";
import CardMoment from "./ui/CardMoment.js";
import ChampionshipChip from "./ui/Championship.js";
import Changelog from "./ui/Changelog.js";
import CityCard from "./ui/CityCard.js";
import CoinIcon from "./ui/CoinIcon.js";
import { cardName } from "./ui/chance-display.js";
import DecisionPanel from "./ui/DecisionPanel.js";
import DecisionWatch from "./ui/DecisionWatch.js";
import DiceExplanation from "./ui/DiceExplanation.js";
import HeldCardHand from "./ui/HeldCardHand.js";
import Icon from "./ui/Icon.js";
import InvitationEntry from "./ui/InvitationEntry.js";
import LuckCardHelp from "./ui/LuckCardHelp.js";
import MatchClock from "./ui/MatchClock.js";
import MatchNews from "./ui/MatchNews.js";
import type { MatchClockState } from "./ui/match-clock.js";
import PauseMenu, { type SettingsTab } from "./ui/PauseMenu.js";
import {
  deviceSeats,
  LobbySeats,
  PlayerAvatar,
  ReturnToLobby,
  RoomLeaderPicker,
  RoomLock,
  WaitingNotice,
  WaitingRoom,
} from "./ui/RoomPeople.js";
import { QuickSettings } from "./ui/RoomSettings.js";
import SoundToggle from "./ui/SoundToggle.js";
import StartOrderMoment from "./ui/StartOrderMoment.js";
import StreamerToggle from "./ui/StreamerToggle.js";
import { sellsTogether, toggleSale } from "./ui/sale-selection.js";
import { cardPlace, seatedPawns, seatPawns } from "./ui/table.js";
import VictoryArt from "./ui/VictoryArt.js";
import "./App.css";

const BoardScene = lazy(() => import("./scene/BoardScene.js"));
const DEFAULT_CONFIG = RoomConfigSchema.parse({});
class SceneBoundary extends Component<
  { children: ReactNode; fallback: ReactNode; onError?: () => void },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(_error: Error, _info: ErrorInfo) {
    /* Keep the accessible board available without WebGL. */
    this.props.onError?.();
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
function Logo({ small = false }: { small?: boolean }) {
  return (
    <span className={`brand ${small ? "brand-small" : ""}`}>
      <span className="brand-mark" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </span>
      polytour<span className="brand-dot">.</span>
    </span>
  );
}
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

function victoryReason(kind: WinKind) {
  const reasons: Record<WinKind, string> = {
    "last-standing": t(
      "Tous les autres joueurs ont fait faillite.",
      "All other players went bankrupt.",
    ),
    "triple-monopoly": t(
      "Trois monopoles : toutes les villes de trois pays.",
      "Three monopolies: every city of three countries.",
    ),
    "line-monopoly": t(
      "Une ligne entière du plateau.",
      "Every property on one side of the board.",
    ),
    "resort-monopoly": t(
      "Toutes les destinations de vacances réunies.",
      "All four beaches.",
    ),
    "round-limit": t(
      "La plus grande fortune à la fin des manches.",
      "Highest net worth at the round limit.",
    ),
    "time-limit": t(
      "La plus grande fortune à la fin du temps imparti.",
      "Highest net worth when time runs out.",
    ),
  };
  return reasons[kind];
}

function MatchResults({
  players,
  pawns,
  result,
  leader,
  leaderName,
  disabled,
  onLobby,
  onLeave,
  onJournal,
  leaving,
}: {
  players: readonly PlayerState[];
  pawns: Readonly<Record<Seat, PawnId>>;
  result: NonNullable<PublicState["result"]>;
  /** Only the room leader brings everyone back for another game. */
  leader: boolean;
  leaderName: string | undefined;
  disabled: boolean;
  onLobby: () => void;
  onLeave: () => void;
  onJournal: (button: HTMLButtonElement) => void;
  leaving: boolean;
}) {
  const winner = players.find((player) => player.seat === result.winner);
  const winnerWealth =
    result.standings.find((standing) => standing.seat === result.winner)
      ?.netWorth ?? 0;
  return (
    <>
      {/* The champion wears the winner's colour; the podium, their pawn. */}
      <div
        className="victory-scene"
        style={
          { "--player-color": PLAYER_COLORS[result.winner] } as CSSProperties
        }
      >
        <VictoryArt seat={result.winner} />
        <PlayerAvatar seat={result.winner} pawn={pawns[result.winner]} />
      </div>
      <div className="match-end-copy">
        <p className="victory-call">{t("Victoire !", "Victory!")}</p>
        <h2 id="winner-heading">
          {winner?.name}
          <span>{t("remporte la partie", "wins the game")}</span>
        </h2>
        <p className="victory-reason">{victoryReason(result.kind)}</p>
        <div className="winner-wealth">
          <span>{t("Fortune finale", "Final net worth")}</span>
          <strong>{money(winnerWealth)}</strong>
        </div>
        <div className="standings-label">
          <span>{t("Classement final", "Final standings")}</span>
          <span>{t("Argent + propriétés", "Cash + properties")}</span>
        </div>
        <ol className="standings">
          {result.standings.map((standing, index) => (
            <li
              key={standing.seat}
              data-winner={standing.seat === result.winner}
              style={
                {
                  "--player-color": PLAYER_COLORS[standing.seat],
                } as CSSProperties
              }
            >
              <span className="standing-rank">{index + 1}</span>
              <span className="standing-color" aria-hidden="true" />
              <b>
                {players.find((player) => player.seat === standing.seat)?.name}
              </b>
              <strong>{money(standing.netWorth)}</strong>
            </li>
          ))}
        </ol>
        {leader ? (
          <ReturnToLobby
            finished
            disabled={disabled || leaving}
            onConfirm={onLobby}
          />
        ) : (
          <p className="results-leader-note">
            {t(
              `${leaderName ?? "Le chef de salle"} peut ramener tout le monde au salon pour une autre partie.`,
              `${leaderName ?? "The room leader"} can bring everyone back to the lobby for another game.`,
            )}
          </p>
        )}
        <ActionButton
          type="button"
          className="button secondary"
          onClick={onLeave}
          disabled={leaving}
          disabledReason={t(
            "Vous quittez la salle. Veuillez patienter.",
            "You are leaving the room. Please wait.",
          )}
        >
          {t("Quitter la salle", "Leave the room")}
        </ActionButton>
        <button
          type="button"
          className="text-button"
          onClick={(event) => onJournal(event.currentTarget)}
        >
          {t("Voir le journal de la partie", "View game log")}
          <Icon name="journal" size={16} />
        </button>
      </div>
    </>
  );
}

function BoardFallback({
  state,
  onSelect,
  saleTargets,
  saleSelected,
  saleBlocked = false,
  targets,
  picked,
  config,
}: {
  state: PublicState | null;
  onSelect: (tile: number) => void;
  saleTargets?: readonly number[];
  saleSelected?: readonly number[];
  saleBlocked?: boolean;
  targets?: readonly number[] | null;
  picked?: number | null;
  config?: GameConfig;
}) {
  const choices = targets ?? saleTargets;
  const chosen = targets != null ? [picked] : saleSelected;
  const boardConfig = state?.config ?? config;
  return (
    <section
      className="flat-board"
      data-sale-active={saleTargets !== undefined}
      data-pick-active={targets != null}
      aria-label={t("Plateau accessible", "Accessible board")}
    >
      <p className="flat-board-note">
        {t("Vue légère du plateau", "Simple board view")}
      </p>
      {getBoard(boardConfig).map((tile) => {
        const owner = state ? getProperty(state, tile.index)?.owner : null;
        return (
          <ActionButton
            type="button"
            key={tile.index}
            style={
              {
                "--tile-color": tileColor(tile.index, boardConfig),
              } as CSSProperties
            }
            data-sale={saleTargets?.includes(tile.index) || undefined}
            data-pick={targets?.includes(tile.index) || undefined}
            aria-pressed={
              choices?.includes(tile.index)
                ? Boolean(chosen?.includes(tile.index))
                : undefined
            }
            aria-label={
              state && saleTargets?.includes(tile.index)
                ? t(
                    `Choisir ${tileName(tile.index, boardConfig)} à vendre · ${money(propertyRefund(state, tile.index))}`,
                    `Select ${tileName(tile.index, boardConfig)} to sell · ${money(propertyRefund(state, tile.index))}`,
                  )
                : undefined
            }
            disabledReason={
              saleBlocked
                ? t(
                    "Attendez la fin de l’action en cours.",
                    "Wait for the current action to finish.",
                  )
                : t(
                    "Choisissez une propriété en surbrillance disponible pour cette action.",
                    "Choose a highlighted property available for this action.",
                  )
            }
            disabled={
              choices !== undefined &&
              (saleBlocked || !choices.includes(tile.index))
            }
            onClick={() => onSelect(tile.index)}
          >
            <span>{tileName(tile.index, boardConfig)}</span>
            <b
              style={owner != null ? { color: PLAYER_TEXTS[owner] } : undefined}
            >
              {state && saleTargets?.includes(tile.index)
                ? `+${money(propertyRefund(state, tile.index))}`
                : state && owner != null
                  ? money(propertyRent(state, tile.index))
                  : tilePrice(
                        tile.index,
                        state ?? (config ? { config } : null),
                      ) != null
                    ? money(
                        tilePrice(
                          tile.index,
                          state ?? (config ? { config } : null),
                        ) ?? 0,
                      )
                    : TILE_ICONS[tile.kind]}
            </b>
          </ActionButton>
        );
      })}
    </section>
  );
}

function eventText(event: GameEvent, state: PublicState): ReactNode | null {
  const name = (seat: PlayerState["seat"]) => (
    <strong
      className="journal-player"
      data-seat={seat}
      style={{ color: PLAYER_TEXTS[seat] }}
    >
      {state.players.find((player) => player.seat === seat)?.name ??
        t("Un joueur", "A player")}
    </strong>
  );
  /** Card effects name the hit city's owner, so everyone sees who was affected. */
  const owner = (tile: number) => {
    const seat = getProperty(state, tile)?.owner;
    return seat == null ? t("la banque", "the bank") : name(seat);
  };
  const entry = (
    icon: Parameters<typeof Icon>[0]["name"],
    content: ReactNode,
  ) => (
    <>
      <Icon name={icon} size={16} />
      <span className="journal-event-text">{content}</span>
    </>
  );
  switch (event.type) {
    case "DiceRolled":
      return entry(
        "dice",
        <>
          {name(event.seat)}{" "}
          {t(
            `lance ${event.dice[0]} + ${event.dice[1]} = ${event.dice[0] + event.dice[1]}${event.isDouble ? " · Double !" : ""}`,
            `rolls ${event.dice[0]} + ${event.dice[1]} = ${event.dice[0] + event.dice[1]}${event.isDouble ? " · Doubles!" : ""}`,
          )}
        </>,
      );
    case "DecisionOpened":
      // Doubles and the Roll Again card already have their own line.
      return event.pending.kind === "roll" && event.pending.again === "start"
        ? entry(
            "dice",
            <>
              {name(event.pending.seat)}{" "}
              {t(
                "s’arrête sur le départ et rejoue",
                "lands on Start and rolls again",
              )}
            </>,
          )
        : null;
    case "PropertyBought":
      return entry(
        "buy",
        <>
          {name(event.seat)}{" "}
          {t(
            `achète ${tileName(event.tile, state.config)} · ${money(event.amount)}`,
            `buys ${tileName(event.tile, state.config)} · ${money(event.amount)}`,
          )}
        </>,
      );
    case "PropertyUpgraded":
      return entry(
        "build",
        <>
          {name(event.seat)}{" "}
          {t(
            `construit à ${tileName(event.tile, state.config)} · ${levelName(event.level)}`,
            `builds in ${tileName(event.tile, state.config)} · ${levelName(event.level)}`,
          )}
        </>,
      );
    case "BoughtOut":
      return entry(
        "buy",
        <>
          {name(event.seat)}{" "}
          {t(
            `rachète ${tileName(event.tile, state.config)} à`,
            `buys out ${tileName(event.tile, state.config)} from`,
          )}{" "}
          {name(event.previousOwner)} · {money(event.amount)}
        </>,
      );
    case "PropertySold":
      return entry(
        "sell",
        <>
          {name(event.seat)}{" "}
          {t(
            `vend ${tileName(event.tile, state.config)} · ${money(event.amount)}`,
            `sells ${tileName(event.tile, state.config)} · ${money(event.amount)}`,
          )}
        </>,
      );
    case "RentPaid":
      return entry(
        "people",
        <>
          {name(event.seat)}{" "}
          {t(`paie ${money(event.amount)} à`, `pays ${money(event.amount)} to`)}{" "}
          {name(event.owner)}
        </>,
      );
    case "SalaryPaid":
      return entry(
        "bank",
        <>
          {name(event.seat)}{" "}
          {t(
            `reçoit ${money(event.amount)} au départ`,
            `receives ${money(event.amount)} at Start`,
          )}
        </>,
      );
    case "CardDrawn":
      return entry(
        "journal",
        <>
          {name(event.seat)}{" "}
          {t(
            `tire « ${cardName(event.card)} »`,
            `draws “${cardName(event.card)}”`,
          )}
          {event.roll !== undefined &&
            t(` · dé ${event.roll}`, ` · die ${event.roll}`)}
        </>,
      );
    case "PropertyDowngraded":
      return entry(
        "build",
        <>
          {tileName(event.tile, state.config)} ({owner(event.tile)}){" "}
          {t("perd un bâtiment", "loses a building")}
        </>,
      );
    case "PowerCut":
      return entry(
        "build",
        <>
          {name(event.seat)}{" "}
          {t(
            `coupe le courant à ${tileName(event.tile, state.config)}`,
            `cuts the power in ${tileName(event.tile, state.config)}`,
          )}{" "}
          ({owner(event.tile)})
        </>,
      );
    case "ShieldRaised":
      return entry(
        "shield",
        <>
          {name(event.seat)}{" "}
          {t(
            `protège ${tileName(event.tile, state.config)}`,
            `shields ${tileName(event.tile, state.config)}`,
          )}
        </>,
      );
    case "ShieldBroken":
      return entry(
        "shield",
        <>
          {t(
            `Le bouclier de ${tileName(event.tile, state.config)}`,
            `The shield on ${tileName(event.tile, state.config)}`,
          )}{" "}
          ({owner(event.tile)}){" "}
          {t("bloque l’attaque de", "blocks the attack from")}{" "}
          {name(event.seat)}
        </>,
      );
    case "PropertyGiven":
      return entry(
        "people",
        <>
          {name(event.seat)}{" "}
          {t(
            `offre ${tileName(event.tile, state.config)} à`,
            `gives ${tileName(event.tile, state.config)} to`,
          )}{" "}
          {name(event.to)}
        </>,
      );
    case "PropertiesSwapped":
      return entry(
        "people",
        <>
          {name(event.seat)}{" "}
          {t(
            `échange ${tileName(event.tile, state.config)} contre ${tileName(event.otherTile, state.config)} avec`,
            `swaps ${tileName(event.tile, state.config)} for ${tileName(event.otherTile, state.config)} with`,
          )}{" "}
          {name(event.otherSeat)}
        </>,
      );
    case "CardUsed":
      return entry(
        "journal",
        <>
          {name(event.seat)}{" "}
          {t(
            `joue « ${cardName(event.card)} »`,
            `plays “${cardName(event.card)}”`,
          )}
        </>,
      );
    case "PlayerControlChanged":
      return event.control === "human"
        ? entry(
            "people",
            <>
              {name(event.seat)}{" "}
              {t("prend une place en cours de partie", "takes a seat mid-game")}
            </>,
          )
        : entry(
            "bot",
            <>
              {name(event.seat)}{" "}
              {t("est maintenant un bot", "is now played by a bot")}
            </>,
          );
    case "PlayerBankrupt":
      return entry(
        "bank",
        <>
          {name(event.seat)} {t("fait faillite", "goes bankrupt")}
        </>,
      );
    case "SentToIsland":
      return entry(
        "pin",
        <>
          {name(event.seat)} {t("séjourne sur l’île", "arrives on the island")}
        </>,
      );
    case "LeftIsland":
      return entry(
        "exit",
        <>
          {name(event.seat)} {t("quitte l’île", "leaves the island")}
        </>,
      );
    case "ChampionshipChanged":
      return event.host
        ? entry(
            "crown",
            t(
              `Championnat à ${tileName(event.host.tile, state.config)} · loyers ×${event.host.multiplier}`,
              `Championship in ${tileName(event.host.tile, state.config)} · rent ×${event.host.multiplier}`,
            ),
          )
        : null;
    case "MoneyTransferred":
      return entry(
        event.from === null || event.to === null ? "bank" : "people",
        <>
          {event.from === null ? t("La banque", "The bank") : name(event.from)}{" "}
          {t(
            `verse ${money(event.amount)} à`,
            `pays ${money(event.amount)} to`,
          )}{" "}
          {event.to === null ? t("la banque", "the bank") : name(event.to)}
        </>,
      );
    case "GameOver":
      return entry(
        "trophy",
        <>
          {name(event.winner)} {t("remporte la partie", "wins the game")}
        </>,
      );
    default:
      return null;
  }
}

function RandomnessPanel({
  value,
  mode,
  onHelp,
  expanded = false,
}: {
  value: RandomnessStatus | null;
  mode: RoomConfig["randomnessMode"];
  onHelp: () => void;
  expanded?: boolean;
}) {
  const proof = value?.proof;
  const commitment = value?.commitment ?? proof;
  function downloadProof() {
    if (!proof) return;
    const href = URL.createObjectURL(
      new Blob([JSON.stringify(proof, null, 2)], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = href;
    link.download = `polytour-dice-${proof.round ?? "crypto"}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  }
  if (mode === "secure") {
    return (
      <details className="proof-panel" open={expanded}>
        <summary>
          <span className="proof-indicator" />
          {t("Dés cryptographiques serveur", "Server-generated dice")}
          <span>↗</span>
        </summary>
        <div className="proof-body">
          {proof ? (
            <p className="proof-result">
              {t(
                `Dernier lancer : ${proof.dice[0]} + ${proof.dice[1]}`,
                `Last roll: ${proof.dice[0]} + ${proof.dice[1]}`,
              )}
            </p>
          ) : (
            <p>{t("Aucun lancer pour le moment.", "No rolls yet.")}</p>
          )}
          <button type="button" className="text-button" onClick={onHelp}>
            {t("Comment fonctionnent les dés ?", "How are the dice rolled?")}
          </button>
        </div>
      </details>
    );
  }
  return (
    <details className="proof-panel" open={expanded}>
      <summary>
        <span
          className={`proof-indicator ${proof?.verified ? "verified" : ""}`}
        />
        {proof?.verified
          ? t("Dernier lancer vérifié", "Last roll verified")
          : t("Dés vérifiables · drand", "Verifiable dice · drand")}
        <span>↗</span>
      </summary>
      <div className="proof-body">
        <p>
          {t(
            "Un signal public futur est choisi avant de connaître son résultat. Le serveur vérifie sa signature, puis transforme les octets en deux dés sans biais de modulo.",
            "A future public beacon round is chosen before its result is known. The server verifies the signature and derives two dice without modulo bias.",
          )}
        </p>
        {commitment && (
          <dl>
            <div>
              <dt>{t("Tour fixé", "Committed round")}</dt>
              <dd>
                {commitment.round ?? t("Crypto serveur", "Server randomness")}
              </dd>
            </div>
            <div>
              <dt>{t("Contexte", "Context")}</dt>
              <dd className="proof-value">{commitment.context}</dd>
            </div>
          </dl>
        )}
        {proof && (
          <>
            <p className="proof-result">
              {t(
                `Dés : ${proof.dice[0]} + ${proof.dice[1]}`,
                `Dice: ${proof.dice[0]} + ${proof.dice[1]}`,
              )}{" "}
              ·{" "}
              {proof.verified
                ? t(
                    "Signature vérifiée par le serveur",
                    "Signature verified by the server",
                  )
                : t(
                    "Source cryptographique serveur",
                    "Server cryptographic source",
                  )}
            </p>
            {proof.randomness && (
              <label>
                {t("Aléa public", "Public randomness")}
                <input
                  readOnly
                  value={proof.randomness}
                  aria-label={t("Aléa public drand", "Public drand randomness")}
                />
              </label>
            )}
            {proof.signature && (
              <label>
                Signature
                <input
                  readOnly
                  value={proof.signature}
                  aria-label={t(
                    "Signature du signal drand",
                    "drand beacon signature",
                  )}
                />
              </label>
            )}
            <button
              type="button"
              className="text-button"
              onClick={() =>
                void navigator.clipboard.writeText(
                  JSON.stringify(proof, null, 2),
                )
              }
            >
              {t("Copier la preuve", "Copy proof")}
              <Icon name="copy" size={15} />
            </button>
            <button
              type="button"
              className="text-button proof-download"
              onClick={downloadProof}
            >
              {t("Télécharger la preuve ↓", "Download proof ↓")}
            </button>
          </>
        )}
        {!commitment && (
          <p className="field-note">
            {t(
              "La preuve apparaîtra après le premier lancer.",
              "The proof appears after the first roll.",
            )}
          </p>
        )}
        <a
          href="https://docs.drand.love/developer/clients/"
          target="_blank"
          rel="noreferrer"
        >
          {t("Comprendre drand ↗", "About drand ↗")}
        </a>
      </div>
    </details>
  );
}
function Help({
  open,
  onClose,
  mode,
  config,
}: {
  open: boolean;
  onClose: () => void;
  mode: RoomConfig["randomnessMode"];
  config: GameConfig;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);
  return (
    <dialog
      ref={dialog}
      className="help-dialog"
      aria-labelledby="help-heading"
      onCancel={onClose}
      onClose={onClose}
    >
      <div className="help-top">
        <h2 id="help-heading">{t("Comment jouer", "How to play")}</h2>
        <button
          type="button"
          className="icon-button"
          aria-label={t("Fermer les règles", "Close rules")}
          onClick={onClose}
        >
          <Icon name="close" />
        </button>
      </div>
      <p>
        {t(
          "Une partie de 2 à 8 joueurs, avec des amis ou des bots.",
          "Two to eight players, with friends or bots.",
        )}
      </p>
      <button
        type="button"
        className="text-button help-card-shortcut"
        onClick={() =>
          dialog.current?.querySelector<HTMLElement>(".help-cards h3")?.focus()
        }
      >
        {t(
          `Voir les ${new Set(chanceDeck(config)).size} cartes Surprise`,
          `View all ${new Set(chanceDeck(config)).size} luck cards`,
        )}
        <Icon name="arrow" size={15} />
      </button>
      <ol className="rules-list">
        <li>
          <b>{t("Lancez et voyagez", "Roll and move")}</b>
          <span>
            {t(
              "Deux dés vous déplacent. Un double vous offre un nouveau lancer si cette option est activée ; trois doubles vous envoient sur l’île.",
              "Move using two dice. Doubles grant another roll when that rule is enabled; three doubles send you to the island.",
            )}
            {config.startExtraRoll === true &&
              t(
                " S’arrêter sur le départ vous fait aussi rejouer.",
                " Landing on Start also lets you roll again.",
              )}
          </span>
        </li>
        <li>
          <b>{t("Achetez et construisez", "Buy and build")}</b>
          <span>
            {t(
              "Choisissez un terrain ou un bâtiment. Vos visiteurs paient le loyer ; les monopoles (toutes les villes d’un pays), les festivals et le championnat l’augmentent.",
              "Choose land or a building. Other players pay rent when they land there; monopolies (every city of a country), festivals and the championship increase the rent.",
            )}
            {config.hotelsAllowed === false &&
              t(
                " Cette salle se joue sans hôtels : trois maisons au plus par ville.",
                " This room plays without Hotels: three houses at most per city.",
              )}
          </span>
        </li>
        <li>
          <b>{t("Gardez une réserve", "Keep cash in reserve")}</b>
          <span>
            {t(
              "Un rachat peut renverser la partie. Vendez des propriétés si vous devez payer plus que votre trésorerie.",
              "A buyout can change ownership. Sell properties if a payment exceeds your cash.",
            )}
          </span>
        </li>
        <li>
          <b>{t("Visez la victoire", "Winning the game")}</b>
          <span>
            {t(
              "Dernier joueur debout, trois monopoles, une ligne complète ou les quatre plages : plusieurs routes mènent à la victoire selon les réglages. À la fin du temps, la fortune totale départage les joueurs.",
              "Win by being the last player standing, holding three monopolies, owning a whole side or all four beaches, depending on the room settings. When time runs out, highest net worth wins.",
            )}
          </span>
        </li>
      </ol>
      {open && <LuckCardHelp config={config} />}
      <section className="help-dice" aria-labelledby="help-dice-heading">
        <h3 id="help-dice-heading">
          {t("Le tirage des dés", "How dice are rolled")}
        </h3>
        {mode === "secure" ? (
          <DiceExplanation />
        ) : (
          <p>
            {t(
              "Cette ancienne salle conserve ses dés drand : chaque lancer attend un signal public et sa signature vérifiée.",
              "This older room keeps its drand dice: each roll waits for a public beacon and a verified signature.",
            )}
          </p>
        )}
      </section>
      <button type="button" className="button primary" onClick={onClose}>
        {t("C’est parti", "Got it")}
        <Icon name="arrow" />
      </button>
    </dialog>
  );
}

// The deciding player's remaining time, as a bar under their name. The engine's
// deadline also holds the animations that open the decision, so the bar waits
// at full until the player's own window starts, then drains in real time.
// CSS runs the drain: no per-second re-render, and it stays smooth.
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

/** Two words beside the active card: what everybody is waiting for. */
function turnLabel(pending: PublicState["pending"], mine: boolean) {
  if (mine) return t("À vous", "Your turn");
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

type GameTool = "journal" | "proof" | "room" | null;

function NetworkStatus({
  ping,
  className,
  onClick,
}: {
  ping: PingState;
  className: string;
  onClick: () => void;
}) {
  const point =
    ping.status === "success"
      ? (ping.value.colo ?? (ping.value.runtime === "local" ? "Local" : "-"))
      : "-";
  const latency =
    ping.status === "success" ? `${ping.value.latencyMs} ms` : "- ms";
  return (
    <button
      type="button"
      className={`network-status ${className}`}
      aria-label={t("Débogage réseau", "Network debug")}
      aria-haspopup="dialog"
      title={t(
        "Ouvrir le débogage réseau. Dernière mesure du ping Cloudflare.",
        "Open network debug. Last Cloudflare ping measurement.",
      )}
      onClick={onClick}
    >
      <span role="status" aria-live="off">
        {point} · {latency}
      </span>
    </button>
  );
}

// THESIS: The PC board fills the screen; the interface occupies its unused corners.
// OWN-WORLD: sky blue, ivory toy controls, four colored pawn identities, physical buttons.
// STORY: watch the board, make the current choice, open a tool only when needed.
// FIRST VIEWPORT: four corner players, discreet top controls, one context action at the bottom.
// FORM: the user's pinned isometric board-game reference; the scene remains the main surface.
function MatchView({
  game,
  credentials,
  room,
  config,
  selected,
  onSelect,
  viewResetKey,
  onViewReset,
  streamer,
  onStreamerChange,
  copied,
  copyRoom,
  onLeave,
  onHelp,
  badges,
  cloudflarePing,
  onDebugActiveChange,
}: {
  game: PublicState;
  credentials: RoomCredentials;
  room: ReturnType<typeof useRoom>;
  config: RoomConfig;
  selected: number | null;
  onSelect: (tile: number) => void;
  /** Bumped to put the board back to its default framing. */
  viewResetKey: number;
  onViewReset: () => void;
  streamer: boolean;
  onStreamerChange: (enabled: boolean) => void;
  copied: boolean;
  copyRoom: () => Promise<void>;
  onLeave: () => void;
  onHelp: () => void;
  /** Shows the network badge and the frame monitor over the board. */
  badges: boolean;
  cloudflarePing: PingState;
  onDebugActiveChange: (active: boolean) => void;
}) {
  const {
    boardZoom: zoom,
    boardViewLocked: viewLocked,
    graphics,
  } = useSettings();
  const [boardZoomAvailable, setBoardZoomAvailable] = useState(false);
  const { serverState, busy, history, reducedMotion } = useDirector();
  const [pauseOpen, setPauseOpen] = useState(game.pause?.kind === "paused");
  const [pauseSettingsTab, setPauseSettingsTab] = useState<SettingsTab>();
  const soloMenuPause = useRef(game.pause?.kind === "paused");
  // Panels opened only to be read leave a solo game running.
  const menuShouldPause = useRef(true);
  const [menuPauses, setMenuPauses] = useState(true);
  const soloObservedPause = useRef(game.pause?.kind === "paused");
  const [tool, setTool] = useState<GameTool>(null);
  const [ledgeShown, setLedgeShown] = useState(true);
  const [rollAnchor, setRollAnchor] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [saleSelection, setSaleSelection] = useState<{
    gameId: string;
    pending: PublicState["pending"];
    tiles: readonly number[];
  } | null>(null);
  const overlayTrigger = useRef<HTMLButtonElement | null>(null);
  const toolRef = useRef<HTMLElement | null>(null);
  const decidingSeat = game.pending?.seat ?? game.activeSeat;
  const authoritative = serverState ?? game;
  // This screen plays its own seat and any local players sharing it. Whoever
  // of them decides now is the seat it acts for; someone waiting acts for none.
  const own = room.you?.seat ?? null;
  const mySeats = deviceSeats(room.lobby, own);
  const humans = authoritative.players.filter(
    (player) => player.control === "human" && !player.bankrupt,
  );
  const pauseSeats = humans.filter((player) => mySeats.includes(player.seat));
  const pauseSeat = pauseSeats[0]?.seat ?? null;
  const solo = humans.length === 1;
  const pausedAt =
    authoritative.pause?.kind === "paused"
      ? authoritative.pause.startedAt
      : null;
  const matchFinished = authoritative.status === "finished";
  const clock = useMemo<MatchClockState>(
    () => ({
      deadline: authoritative.matchDeadline,
      finished: matchFinished,
      pausedAt,
    }),
    [authoritative.matchDeadline, matchFinished, pausedAt],
  );
  const pauseBlocked =
    room.pending ||
    room.leaving ||
    room.connection !== "online" ||
    (room.randomness !== null && room.randomness.status !== "resolved");
  const pauseAnnouncement = authoritative.pause
    ? `${authoritative.pause.kind}:${authoritative.pause.kind === "vote" ? authoritative.pause.deadline : authoritative.pause.startedAt}`
    : null;
  useEffect(() => {
    if (pauseAnnouncement && !solo) {
      setTool(null);
      setInspectorOpen(false);
      setPauseSettingsTab(undefined);
      setPauseOpen(true);
    }
  }, [pauseAnnouncement, solo]);
  // Only this tab's menu lifecycle can automatically resume its solo pause.
  // Another tab may keep its menu closed without undoing the shared pause.
  useEffect(() => {
    if (
      !solo ||
      pauseSeat === null ||
      pauseBlocked ||
      authoritative.status !== "active"
    )
      return;
    if (authoritative.pause?.kind === "paused") {
      if (!soloMenuPause.current) return;
      soloObservedPause.current = true;
      if (!pauseOpen) {
        soloMenuPause.current = false;
        room.act({ type: "ResumeGame" }, pauseSeat);
      }
    } else if (soloObservedPause.current && !authoritative.pause) {
      soloObservedPause.current = false;
      soloMenuPause.current = false;
      setPauseOpen(false);
    } else if (
      pauseOpen &&
      menuShouldPause.current &&
      !authoritative.pause &&
      authoritative.pending &&
      authoritative.pending.deadline > Date.now()
    ) {
      soloMenuPause.current = true;
      room.act({ type: "RequestPause" }, pauseSeat);
    }
  }, [solo, pauseSeat, pauseBlocked, pauseOpen, authoritative, room.act]);
  const openPauseMenu = (
    settingsTab?: SettingsTab,
    pauseGame = true,
    trigger?: HTMLButtonElement,
  ) => {
    overlayTrigger.current = trigger ?? null;
    menuShouldPause.current = pauseGame;
    setMenuPauses(pauseGame);
    soloMenuPause.current = solo && pauseGame;
    setPauseSettingsTab(settingsTab);
    setTool(null);
    setInspectorOpen(false);
    setPauseOpen(true);
  };
  const authoritativeSeat =
    authoritative.pending?.seat ?? authoritative.activeSeat;
  const controlSeat = mySeats.includes(authoritativeSeat)
    ? authoritativeSeat
    : own;
  const sharedScreen = mySeats.length > 1;
  const pawns = useMemo(() => seatPawns(room.lobby), [room.lobby]);
  const seats = game.players.map((player) => player.seat);
  // More than the standard table: two smaller cards share a corner.
  const crowded = seats.length > ECONOMY.standardPlayers;
  const leader = own !== null && own === room.lobby?.hostSeat;
  const leaderName = room.lobby?.seats.find(
    (entry) => entry.seat === room.lobby?.hostSeat,
  )?.name;
  // People at the door of a locked room, and people who want a place.
  const requests = leader
    ? (room.lobby?.waiting.filter(
        (member) => !member.approved || member.wants !== null,
      ).length ?? 0)
    : 0;
  const replaceable = replaceablePlayers(authoritative, room.lobby);
  const absent = replaceable.filter((player) => player.control === "human");
  const member = room.you?.member ?? null;
  const admitted = room.lobby?.waiting.some(
    (entry) => entry.id === member && entry.approved,
  );
  // Someone who waits without having chosen a place, while one could be theirs.
  const waiting =
    room.lobby?.waiting.filter((entry) => entry.approved && entry.online) ?? [];
  const undecided = waiting.filter((entry) => entry.wants === null);
  const offer: SeatOffer | null =
    leader && absent.length && undecided.length
      ? { waiting: undecided.map((entry) => entry.name), absent }
      : null;
  const offerKey = `${absent.map(({ seat }) => seat)}/${undecided.map(({ id }) => id)}`;
  const [laterOffer, setLaterOffer] = useState<string | null>(null);
  const [gift, setGift] = useState<SeatGift | null>(null);
  // Only the leader of a running match gives a place, and only one still in play.
  if (
    gift &&
    (!leader ||
      !authoritative.players.some(
        (player) =>
          player.seat === gift.seat &&
          !player.bankrupt &&
          authoritative.status === "active",
      ))
  )
    setGift(null);
  // A bot's place changes hands at once; a person's place asks first.
  const give = (member: string | null, name: string, seat: Seat) => {
    if (isAbsent(room.lobby, seat))
      setGift({
        seat,
        name:
          room.lobby?.seats.find((entry) => entry.seat === seat)?.name ?? "",
        to: { name, member },
      });
    else if (member === null) room.replaceBotLocally(seat, name);
    else room.replaceBot(member, seat);
  };
  const giveToMember = (id: string, seat: Seat) =>
    give(
      id,
      room.lobby?.waiting.find((entry) => entry.id === id)?.name ?? "",
      seat,
    );
  /** Straight to the question when someone waits, else how to invite them. */
  const replaceAbsent = (
    seat: Seat,
    name: string,
    trigger: HTMLButtonElement,
  ) => {
    if (waiting.length)
      setGift({
        seat,
        name,
        to:
          waiting.length === 1
            ? { name: waiting[0].name, member: waiting[0].id }
            : null,
      });
    else showTool("room", trigger);
  };
  const doubted = room.lobby?.seats.find((entry) => entry.seat === own);
  useSignOfLife((doubted?.missed ?? 0) > 0, room.here);
  // Only a place that can still change hands is worth asking about.
  const thoughtGone = mySeats.some((seat) => isAbsent(room.lobby, seat));
  const askStillHere =
    room.connection === "online" &&
    authoritative.status === "active" &&
    pauseSeats.length > 0 &&
    (thoughtGone || (doubted?.missed ?? 0) > 0);
  const seatRequests = leader &&
    room.lobby &&
    (room.lobby.waiting.some((entry) => entry.wants !== null) ||
      (offer && laterOffer !== offerKey)) && (
      <SeatRequests
        lobby={room.lobby}
        pawns={pawns}
        offer={laterOffer === offerKey ? null : offer}
        disabled={room.connection !== "online" || room.pending}
        onAccept={giveToMember}
        onDecline={room.declineClaim}
        onOffer={(current, trigger) => {
          if (current.absent.length === 1)
            replaceAbsent(
              current.absent[0].seat,
              current.absent[0].name,
              trigger,
            );
          else {
            setPauseOpen(false);
            showTool("room", trigger);
          }
        }}
        onLater={() => setLaterOffer(offerKey)}
      />
    );
  const ownPlayer = game.players.find((player) => player.seat === controlSeat);
  const salePending =
    controlSeat !== null &&
    authoritative.status === "active" &&
    authoritative.pending?.kind === "sell" &&
    authoritative.pending.seat === controlSeat &&
    !authoritative.players.find((player) => player.seat === controlSeat)
      ?.bankrupt
      ? authoritative.pending
      : null;
  const saleTargets = salePending
    ? legalActions(authoritative, salePending.seat).flatMap((action) =>
        action.type === "Sell" ? [action.tile] : [],
      )
    : [];
  const saleBlocked =
    pausedAt !== null ||
    busy ||
    room.pending ||
    room.leaving ||
    room.connection !== "online" ||
    (room.randomness !== null && room.randomness.status !== "resolved");
  // A new decision or recovered snapshot requires a fresh, deliberate choice.
  const saleSelected =
    salePending &&
    !busy &&
    room.connection === "online" &&
    saleSelection?.gameId === authoritative.gameId &&
    saleSelection.pending === salePending
      ? saleSelection.tiles.filter((tile) => saleTargets.includes(tile))
      : [];
  const decisionSelected = salePending ? null : selected;
  // Travel, festival and card choices are answered by clicking the board.
  const decisionState = serverState ?? game;
  const ownPick =
    !busy &&
    controlSeat !== null &&
    (room.randomness === null || room.randomness.status === "resolved") &&
    decisionState.status === "active" &&
    decisionState.pending?.seat === controlSeat &&
    !ownPlayer?.bankrupt &&
    isBoardPick(decisionState);
  const picking = ownPick && pausedAt === null;
  const pickTargets = useMemo(
    () =>
      picking && controlSeat !== null
        ? boardPickActions(decisionState, controlSeat).map(
            (action) => action.tile,
          )
        : null,
    [picking, decisionState, controlSeat],
  );
  const pickKey = boardPickKey(decisionState);
  // The panel of these choices sits over the board's front corner.
  const ledgeCovered = ownPick || (salePending !== null && !busy);
  const clockOnLedge = boardZoomAvailable && !ledgeCovered;
  const [pick, setPick] = useState<{
    key: string;
    tile: number;
    pending: PublicState["pending"];
  } | null>(null);
  const picked =
    pickTargets &&
    room.connection === "online" &&
    pick?.key === pickKey &&
    pick.pending === decisionState.pending &&
    pickTargets.includes(pick.tile)
      ? pick.tile
      : null;
  // The others follow the city this screen's player is looking at: in a sale,
  // the latest one still selected.
  const looking = salePending ? (saleSelected.at(-1) ?? null) : picked;
  const sentLook = useRef<string | null>(null);
  const { consider } = room;
  useEffect(() => {
    if (controlSeat === null || (!salePending && !picking)) {
      sentLook.current = null;
      return;
    }
    // A pause only hides the sale: the choice is there again when it ends.
    if (pausedAt !== null) return;
    const look = `${controlSeat}:${looking}`;
    if (sentLook.current === look) return;
    // Nothing to say before the first look of a decision.
    if (sentLook.current === null && looking === null) return;
    // Browsing the list with the keyboard only shares where it settles.
    const timer = setTimeout(() => {
      sentLook.current = look;
      consider(looking, controlSeat);
    }, 90);
    return () => clearTimeout(timer);
  });
  const pending = authoritative.pending;
  // Bots answer in a moment: only their sales, often several, are worth a bar.
  const watchedPending =
    pending !== null &&
    authoritative.status === "active" &&
    pausedAt === null &&
    !busy &&
    !mySeats.includes(pending.seat) &&
    (pending.kind === "sell" ||
      (isBoardPick(authoritative) &&
        authoritative.players.some(
          (player) =>
            player.seat === pending.seat && player.control === "human",
        )))
      ? pending
      : null;
  const watchedTile =
    watchedPending && room.considering?.seat === watchedPending.seat
      ? room.considering.tile
      : null;
  const watch = useMemo(() => {
    if (!watchedPending) return null;
    const targets =
      watchedPending.kind === "sell"
        ? legalActions(authoritative, watchedPending.seat).flatMap((action) =>
            action.type === "Sell" ? [action.tile] : [],
          )
        : watchedTile === null
          ? []
          : [watchedTile];
    return { seat: watchedPending.seat, targets, tile: watchedTile };
  }, [watchedPending, watchedTile, authoritative]);
  // The bar or panel at the bottom centre already names the decision and needs
  // the room there; the cards of the upper corners keep their label.
  const bottomTaken =
    watchedPending !== null ||
    own === null ||
    (game.pending !== null &&
      game.pending.kind !== "roll" &&
      mySeats.includes(game.pending.seat));
  const diceToolLabel =
    config.randomnessMode === "drand"
      ? t("Dés et preuve", "Dice and proof")
      : t("À propos des dés", "About the dice");
  const toolsTitle =
    tool === "journal"
      ? t("Carnet de voyage", "Game log")
      : tool === "proof"
        ? diceToolLabel
        : t("Votre salle", "Your room");
  const journalEntries = history
    .map((event, index) => ({ content: eventText(event, game), key: index }))
    .filter((item) => item.content !== null)
    .slice(-40)
    .reverse();
  function showTool(
    next: Exclude<GameTool, null>,
    trigger?: HTMLButtonElement,
  ) {
    overlayTrigger.current = trigger ?? null;
    setTool((current) => (current === next ? null : next));
    setInspectorOpen(false);
  }
  function closeTools() {
    setTool(null);
    setInspectorOpen(false);
    overlayTrigger.current?.focus();
  }
  function inspectTile(tile: number) {
    if (salePending) {
      if (saleBlocked || !saleTargets.includes(tile)) return;
      setSaleSelection({
        gameId: authoritative.gameId,
        pending: salePending,
        tiles: toggleSale(saleSelected, tile, sellsTogether(authoritative)),
      });
      setInspectorOpen(false);
      setTool(null);
      return;
    }
    overlayTrigger.current = null;
    onSelect(tile);
    setInspectorOpen(true);
    setTool(null);
  }
  function choosePick(tile: number) {
    if (!saleBlocked && pickTargets?.includes(tile))
      setPick({ key: pickKey, tile, pending: decisionState.pending });
  }
  function selectOnBoard(tile: number) {
    // While choosing, other spaces are inert so a misclick never opens a panel.
    if (pickTargets) choosePick(tile);
    else inspectTile(tile);
  }
  // A pause that ends reopens the same sale, only with a later deadline.
  const saleResumed =
    salePending !== null &&
    history.some(
      (event) => event.type === "GameResumed" && event.pending === salePending,
    );
  // Other events, such as a pause vote, leave the seller's choice alone.
  useEffect(() => {
    setSaleSelection((previous) => {
      if (
        previous?.gameId !== authoritative.gameId ||
        room.connection !== "online"
      )
        return null;
      if (previous.pending === salePending) return previous;
      return saleResumed ? { ...previous, pending: salePending } : null;
    });
  }, [authoritative.gameId, salePending, saleResumed, room.connection]);
  useEffect(() => {
    setPick((previous) =>
      previous &&
      (previous.key !== pickKey ||
        previous.pending !== decisionState.pending ||
        room.connection !== "online" ||
        busy)
        ? null
        : previous,
    );
  }, [pickKey, decisionState.pending, room.connection, busy]);
  useEffect(() => {
    if (salePending || picking) {
      setInspectorOpen(false);
      setTool(null);
    }
  }, [salePending, picking]);
  useEffect(() => {
    if (!tool) return;
    const frame = requestAnimationFrame(() => {
      toolRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [tool]);
  useEffect(() => {
    const closeOverlays = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setTool(null);
        setInspectorOpen(false);
        overlayTrigger.current?.focus();
      }
    };
    window.addEventListener("keydown", closeOverlays);
    return () => {
      window.removeEventListener("keydown", closeOverlays);
    };
  }, []);
  return (
    <>
      <div className="board-stage">
        <SceneBoundary
          onError={() => setBoardZoomAvailable(false)}
          fallback={
            <BoardFallback
              state={game}
              onSelect={selectOnBoard}
              targets={pickTargets}
              picked={picked}
              saleTargets={salePending ? saleTargets : undefined}
              saleSelected={saleSelected}
              saleBlocked={saleBlocked}
            />
          }
        >
          <Suspense
            fallback={
              <div className="scene-loading">
                <span className="spinner" />
                {t("Votre plateau prend place…", "Loading board…")}
              </div>
            }
          >
            <BoardScene
              state={game}
              pawns={pawns}
              ownSeat={own}
              selected={decisionSelected}
              onSelect={selectOnBoard}
              targets={pickTargets}
              picked={picked}
              pickKey={pickKey}
              pickSeat={controlSeat ?? undefined}
              watch={watch}
              zoom={zoom}
              onZoom={(next) => updateSettings({ boardZoom: next })}
              viewResetKey={viewResetKey}
              viewLocked={viewLocked}
              interactiveZoom
              onWebGlAvailableChange={setBoardZoomAvailable}
              graphics={graphics}
              onRollAnchor={setRollAnchor}
              saleSeat={salePending ? salePending.seat : undefined}
              saleSelected={saleSelected}
              saleBlocked={saleBlocked}
              clock={clockOnLedge ? clock : undefined}
              onClockShown={setLedgeShown}
            />
          </Suspense>
        </SceneBoundary>
      </div>

      <CardMoment obscured={pauseOpen} ownSeat={sharedScreen ? null : own} />

      <header className="match-topbar">
        <Logo small />
        <div className="match-time">
          {game.config.timeLimitMinutes !== null &&
            game.config.roundLimit < 10_000 && (
              <span>
                {t(
                  `Manche ${game.round}/${game.config.roundLimit}`,
                  `Round ${game.round}/${game.config.roundLimit}`,
                )}
              </span>
            )}
          {/* The board's front corner carries it, unless that is out of view. */}
          {!(clockOnLedge && ledgeShown) && <MatchClock clock={clock} />}
          {pausedAt !== null && (
            <button
              type="button"
              className="text-button"
              onClick={() => openPauseMenu()}
            >
              {t("Partie en pause", "Game paused")}
            </button>
          )}
        </div>
        <ChampionshipChip
          state={game}
          disabled={pickTargets != null || salePending != null}
          onInspect={inspectTile}
        />
        {/* Only a problem is worth reading: a healthy connection stays silent. */}
        <span
          className="match-connection"
          role="status"
          data-state={room.connection}
        >
          {room.connection !== "online" && (
            <>
              <span className="connection-dot" data-state={room.connection} />
              {room.connection === "offline"
                ? t("Hors ligne", "Offline")
                : t("Reconnexion…", "Reconnecting…")}
            </>
          )}
        </span>
      </header>

      <div className="match-alerts">
        {askStillHere && <StillHere absent={thoughtGone} onHere={room.here} />}
        {!pauseOpen && tool !== "room" && seatRequests}
        <LeaderNews lobby={room.lobby} own={own} pawns={pawns} />
        <MatchNews own={own} pawns={pawns} />
      </div>

      <nav
        className="game-tools"
        aria-label={t("Outils de la partie", "Game tools")}
      >
        <SoundToggle compact />
        <ActionButton
          type="button"
          className="game-tool-button"
          aria-label={t("Recentrer le plateau", "Reset board view")}
          data-help-title={t("Recentrer le plateau", "Reset board view")}
          data-help-message={t(
            "Revenir à la vue par défaut.",
            "Return to the default view.",
          )}
          data-help-pin="false"
          disabled={!boardZoomAvailable}
          disabledReason={t(
            "Le recentrage est disponible sur le plateau 3D.",
            "Reset view is available on the 3D board.",
          )}
          onClick={onViewReset}
        >
          <Icon name="target" size={18} />
        </ActionButton>
        <button
          type="button"
          className="game-tool-button"
          aria-label={t("Carnet de voyage", "Game log")}
          title={t("Carnet de voyage", "Game log")}
          aria-expanded={tool === "journal"}
          aria-controls="game-tool-panel"
          onClick={(event) => showTool("journal", event.currentTarget)}
        >
          <Icon name="journal" size={18} />
        </button>
        <button
          type="button"
          className={`game-tool-button ${room.randomness?.proof?.verified ? "proof-verified" : ""}`}
          aria-label={diceToolLabel}
          title={diceToolLabel}
          aria-expanded={tool === "proof"}
          onClick={(event) => showTool("proof", event.currentTarget)}
        >
          <Icon
            name={config.randomnessMode === "drand" ? "shield" : "dice"}
            size={18}
          />
        </button>
        <button
          type="button"
          className="game-tool-button"
          aria-label={t("Règles de la partie", "Game rules")}
          title={t("Règles de la partie", "Game rules")}
          aria-haspopup="dialog"
          onClick={(event) =>
            openPauseMenu("rules", false, event.currentTarget)
          }
        >
          <Icon name="sliders" size={18} />
        </button>
        <button
          type="button"
          className="game-tool-button"
          aria-label={
            requests
              ? t(
                  `Inviter des joueurs · ${requests} demande${requests > 1 ? "s" : ""}`,
                  `Invite players · ${requests} request${requests > 1 ? "s" : ""}`,
                )
              : t("Inviter des joueurs", "Invite players")
          }
          title={t("Inviter des joueurs", "Invite players")}
          aria-expanded={tool === "room"}
          onClick={(event) => showTool("room", event.currentTarget)}
        >
          <Icon name="people" size={18} />
          {requests > 0 && (
            <span className="tool-badge" aria-hidden="true">
              {requests}
            </span>
          )}
        </button>
        <button
          type="button"
          className="game-tool-button"
          aria-label={t("Comment jouer", "How to play")}
          title={t("Comment jouer", "How to play")}
          onClick={onHelp}
        >
          <Icon name="book" size={18} />
        </button>
        <button
          type="button"
          className="game-tool-button"
          aria-label={t("Menu pause", "Pause menu")}
          title={t("Menu pause", "Pause menu")}
          aria-haspopup="dialog"
          aria-expanded={pauseOpen}
          onClick={() => openPauseMenu()}
        >
          <Icon name="pause" size={18} />
        </button>
      </nav>

      <section
        className="player-roster"
        data-crowded={crowded}
        aria-label={t("Joueurs de la partie", "Players")}
      >
        {game.players.map((player) => {
          const active =
            decidingSeat === player.seat && game.status === "active";
          const presence = room.lobby?.seats.find(
            (entry) => entry.seat === player.seat,
          );
          const place = cardPlace(player.seat, seats);
          const gone = absent.some((entry) => entry.seat === player.seat);
          const botLabel = `Bot · ${botDifficultyName(player.botDifficulty ?? game.config.botDifficulty)}`;
          const lots = t(
            `${player.properties.length} propriété${player.properties.length > 1 ? "s" : ""}`,
            `${player.properties.length} ${player.properties.length === 1 ? "property" : "properties"}`,
          );
          return (
            <motion.article
              key={player.seat}
              data-seat={player.seat}
              data-side={place.side}
              data-edge={place.edge}
              data-absent={gone || undefined}
              data-own={player.seat === own || undefined}
              className={`player-card ${active ? "active" : ""} ${player.bankrupt ? "bankrupt" : ""}`}
              style={
                {
                  ...playerStyle(player.seat),
                  "--hud-rank": place.rank,
                  // The portrait says it wherever the ribbon does not.
                  ...(leader || player.seat === own
                    ? { "--absent-label": `"${t("Absent", "Away")}"` }
                    : {}),
                } as CSSProperties
              }
              animate={{ opacity: player.bankrupt ? 0.7 : 1 }}
              transition={{ duration: reducedMotion ? 0 : 0.2 }}
            >
              <PlayerAvatar seat={player.seat} pawn={pawns[player.seat]} />
              <div className="player-card-body">
                <div className="player-name-row">
                  <strong title={player.name}>{player.name}</strong>
                  {player.heldCards.length > 0 && (
                    <HeldCardHand
                      cards={player.heldCards}
                      config={game.config}
                      below={place.edge === "top"}
                    />
                  )}
                  {leader && gone && !mySeats.includes(player.seat) ? (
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
                      onClick={(event) =>
                        replaceAbsent(
                          player.seat,
                          player.name,
                          event.currentTarget,
                        )
                      }
                    >
                      {t("Remplacer", "Replace")}
                    </button>
                  ) : leader &&
                    player.control === "bot" &&
                    replaceable.some((bot) => bot.seat === player.seat) ? (
                    <button
                      type="button"
                      className="bot-swap"
                      aria-expanded={tool === "room"}
                      aria-label={t(
                        `${botLabel}. Remplacer ${player.name} par un ami`,
                        `${botLabel}. Replace ${player.name} with a friend`,
                      )}
                      title={t("Remplacer par un ami", "Replace with a friend")}
                      onClick={(event) => showTool("room", event.currentTarget)}
                    >
                      {crowded ? "Bot" : botLabel}
                    </button>
                  ) : (
                    (mySeats.includes(player.seat) ||
                      player.bankrupt ||
                      player.control === "bot" ||
                      gone ||
                      !presence?.online) && (
                      <span
                        className={
                          gone && !mySeats.includes(player.seat)
                            ? "absent-tag"
                            : undefined
                        }
                        title={player.control === "bot" ? botLabel : undefined}
                      >
                        {player.seat === own
                          ? t("Vous", "You")
                          : player.bankrupt
                            ? t("Faillite", "Bankrupt")
                            : mySeats.includes(player.seat)
                              ? t("Ce PC", "This PC")
                              : player.control === "bot"
                                ? crowded
                                  ? "Bot"
                                  : botLabel
                                : gone
                                  ? t("Absent", "Away")
                                  : t("Hors ligne", "Offline")}
                      </span>
                    )
                  )}
                </div>
                <TurnTimer
                  // A new decision restarts the bar, even for the same seat.
                  key={active ? game.pending?.deadline : "idle"}
                  pending={active ? game.pending : null}
                  config={game.config}
                  pausedAt={pausedAt}
                />
                <div
                  className="player-cash"
                  title={t(
                    `Fortune ${money(netWorth(game, player.seat))} · ${lots}`,
                    `Net worth ${money(netWorth(game, player.seat))} · ${lots}`,
                  )}
                >
                  <CoinIcon />
                  <MoneyCounter value={player.cash} />
                </div>
              </div>
              {!player.bankrupt && (
                <span
                  className="player-lots"
                  role="img"
                  aria-label={lots}
                  title={lots}
                >
                  <Icon name="build" size={14} />
                  {player.properties.length}
                </span>
              )}
              {active && !(bottomTaken && place.edge === "bottom") && (
                <span className="player-turn" aria-hidden="true">
                  {turnLabel(game.pending, mySeats.includes(player.seat))}
                </span>
              )}
              {player.heldCards.length > 0 && (
                <span
                  className="player-held-cards"
                  role="img"
                  title={player.heldCards.map(cardName).join(" · ")}
                  aria-label={t(
                    `${player.heldCards.length} carte${player.heldCards.length > 1 ? "s" : ""}`,
                    `${player.heldCards.length} card${player.heldCards.length === 1 ? "" : "s"}`,
                  )}
                >
                  ×{player.heldCards.length}
                </span>
              )}
            </motion.article>
          );
        })}
      </section>

      <AnimatePresence mode="wait">
        {game.status === "finished" && game.result && !busy ? (
          <motion.section
            key="finished"
            className="end-panel match-end-panel"
            aria-labelledby="winner-heading"
            initial={reducedMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.35 }}
          >
            <MatchResults
              players={game.players}
              pawns={pawns}
              result={game.result}
              leader={leader}
              leaderName={leaderName}
              disabled={room.connection !== "online"}
              onLobby={room.returnToLobby}
              onLeave={onLeave}
              onJournal={(button) => showTool("journal", button)}
              leaving={room.leaving}
            />
          </motion.section>
        ) : (
          <motion.div
            key="decision"
            className="contextual-action"
            style={
              rollAnchor
                ? ({
                    "--roll-x": `${rollAnchor.x}px`,
                    "--roll-y": `${rollAnchor.y}px`,
                  } as CSSProperties)
                : undefined
            }
            data-sale={Boolean(salePending && !busy)}
            initial={false}
            animate={{ opacity: 1 }}
          >
            {own === null &&
              (admitted && room.lobby && member !== null ? (
                <TakeBotSeat
                  lobby={room.lobby}
                  member={member}
                  state={authoritative}
                  pawns={pawns}
                  disabled={room.connection !== "online" || room.leaving}
                  obscured={tool !== null || inspectorOpen}
                  onClaim={room.claimSeat}
                />
              ) : (
                <div className="spectator-note">
                  <WaitingNotice lobby={room.lobby} member={member} />
                </div>
              ))}
            {watchedPending && (
              <DecisionWatch
                state={authoritative}
                pending={watchedPending}
                tile={watchedTile}
                pawns={pawns}
              />
            )}
            <DecisionPanel
              state={serverState ?? game}
              seat={controlSeat}
              playerName={
                sharedScreen && controlSeat !== null
                  ? authoritative.players.find(
                      (player) => player.seat === controlSeat,
                    )?.name
                  : undefined
              }
              act={(action) =>
                room.act(
                  action,
                  controlSeat !== null && controlSeat !== own
                    ? controlSeat
                    : undefined,
                )
              }
              blocked={saleBlocked}
              randomness={room.randomness}
              obscured={pauseOpen || pausedAt !== null}
              selected={decisionSelected}
              saleTiles={saleSelected}
              onSelect={salePending ? inspectTile : onSelect}
              picked={picked}
              onPick={choosePick}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {inspectorOpen && (
        <CityCard
          state={game}
          seat={controlSeat}
          selected={selected}
          onClose={closeTools}
        />
      )}
      <AnimatePresence>
        {tool && (
          <motion.section
            id="game-tool-panel"
            ref={toolRef}
            key={tool}
            className={`tool-drawer${tool === "journal" ? " tool-drawer--journal" : ""}`}
            aria-labelledby="tool-title"
            initial={reducedMotion ? false : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.2 }}
          >
            <div className="tool-drawer-head">
              <h2 id="tool-title">{toolsTitle}</h2>
              <button
                type="button"
                className="icon-button"
                aria-label={t("Fermer les outils", "Close tools")}
                onClick={closeTools}
              >
                <Icon name="close" size={17} />
              </button>
            </div>
            {tool === "journal" && (
              <div className="journal">
                <p className="held-cards-note">
                  {ownPlayer?.heldCards.length
                    ? t(
                        `Vos cartes : ${ownPlayer.heldCards.map(cardName).join(" · ")}`,
                        `Your cards: ${ownPlayer.heldCards.map(cardName).join(" · ")}`,
                      )
                    : t(
                        "Toutes les actions récentes de la partie.",
                        "Recent game actions.",
                      )}
                </p>
                <ol>
                  {journalEntries.map((item) => (
                    <li key={item.key}>{item.content}</li>
                  ))}
                </ol>
                {journalEntries.length === 0 && (
                  <p>
                    {t(
                      "Lancez les dés pour commencer.",
                      "Roll the dice to start.",
                    )}
                  </p>
                )}
              </div>
            )}
            {tool === "proof" && (
              <RandomnessPanel
                value={room.randomness}
                mode={config.randomnessMode}
                onHelp={() => {
                  closeTools();
                  onHelp();
                }}
                expanded
              />
            )}
            {tool === "room" && (
              <div className="room-tool">
                <span className="small-label">
                  {t("Code de votre salle", "Room code")}
                </span>
                <div className="room-tool-code">
                  <strong>
                    {streamer
                      ? t("Code masqué", "Code hidden")
                      : credentials.roomCode}
                  </strong>
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => void copyRoom()}
                  >
                    <Icon name={copied ? "check" : "copy"} size={16} />
                    {copied
                      ? t("Invitation copiée", "Invite copied")
                      : t("Copier l’invitation", "Copy invite")}
                  </button>
                </div>
                <WaitingRoom
                  lobby={room.lobby}
                  places={replaceable}
                  leader={leader}
                  disabled={room.connection !== "online"}
                  onAdmit={room.admit}
                  onDeny={room.deny}
                  onReplaceBot={giveToMember}
                  onDeclineClaim={room.declineClaim}
                />
                {leader && (
                  <ReplacePlayers
                    state={authoritative}
                    lobby={room.lobby}
                    pawns={pawns}
                    disabled={room.connection !== "online" || room.pending}
                    onLocal={(seat, name) => give(null, name, seat)}
                  />
                )}
                {leader ? (
                  <div className="leader-tools">
                    <h3>{t("Vous menez la salle", "You lead this room")}</h3>
                    <RoomLock
                      locked={room.lobby?.locked ?? false}
                      pending={room.pending}
                      disabled={room.connection !== "online"}
                      onChange={room.lock}
                    />
                    <ReturnToLobby
                      finished={game.status === "finished"}
                      disabled={room.connection !== "online"}
                      onConfirm={() => {
                        closeTools();
                        room.returnToLobby();
                      }}
                    />
                  </div>
                ) : (
                  <p className="leader-note">
                    <Icon name="crown" size={14} />
                    {t(
                      `Chef de salle : ${leaderName ?? "-"}`,
                      `Room leader: ${leaderName ?? "-"}`,
                    )}
                  </p>
                )}
                {room.lobby && (
                  <RoomLeaderPicker
                    lobby={room.lobby}
                    leader={leader}
                    disabled={
                      room.pending ||
                      room.leaving ||
                      room.connection !== "online"
                    }
                    onTransferHost={room.transferHost}
                  />
                )}
              </div>
            )}
          </motion.section>
        )}
      </AnimatePresence>

      {badges && (
        <NetworkStatus
          className="match-network"
          ping={cloudflarePing}
          onClick={() => openPauseMenu("debug")}
        />
      )}
      {pauseOpen && (
        <PauseMenu
          initialSettingsTab={pauseSettingsTab}
          rules={{ config, disabled: true, onChange: () => {} }}
          requests={seatRequests}
          willPause={menuPauses}
          returnFocus={overlayTrigger}
          game={authoritative}
          mySeats={mySeats}
          blocked={pauseBlocked}
          solo={solo}
          error={room.error}
          onRequestPause={() => {
            if (pauseSeat !== null)
              room.act({ type: "RequestPause" }, pauseSeat);
          }}
          onVote={(seat, accept) =>
            room.act({ type: "VotePause", accept }, seat)
          }
          onResume={() => {
            if (pauseSeat !== null) room.act({ type: "ResumeGame" }, pauseSeat);
            setPauseOpen(false);
          }}
          onClose={() => {
            setPauseOpen(false);
          }}
          onLeave={() => {
            setPauseOpen(false);
            onLeave();
          }}
          onViewReset={onViewReset}
          zoomAvailable={boardZoomAvailable}
          streamer={streamer}
          onStreamerChange={onStreamerChange}
          connection={room.connection}
          ping={cloudflarePing}
          roomDebug={room.roomDebug}
          ownSeat={own}
          onDebugActiveChange={onDebugActiveChange}
          bank={{
            received: authoritative.bankReceived,
            paidOut: authoritative.bankPaidOut,
            balance: authoritative.bankReceived - authoritative.bankPaidOut,
          }}
        />
      )}
      {gift && leader && room.lobby && (
        <GiveSeat
          gift={gift}
          lobby={room.lobby}
          pawns={pawns}
          disabled={room.connection !== "online" || room.pending}
          onPick={setGift}
          onGive={({ seat, to }) => {
            setGift(null);
            if (to?.member) room.replaceBot(to.member, seat);
            else if (to) room.replaceBotLocally(seat, to.name);
          }}
          onCancel={() => setGift(null)}
        />
      )}
      {badges && (
        <div id="frame-monitor" className="frame-monitor">
          {t(
            "Scène au repos · rendu à la demande",
            "Scene idle · on-demand rendering",
          )}
        </div>
      )}
    </>
  );
}

function App() {
  useLocale();
  const [invitationCode, setInvitationCode] = useState<string | null>(
    () =>
      new URLSearchParams(window.location.search)
        .get("room")
        ?.trim()
        .toUpperCase() ?? null,
  );
  const invalidInvitation =
    invitationCode !== null &&
    !RoomCodeSchema.safeParse(invitationCode).success;
  const [credentials, setCredentials] = useState<RoomCredentials | null>(() => {
    const saved = readCredentials();
    return invitationCode !== null && saved?.roomCode !== invitationCode
      ? null
      : saved;
  });
  const [name, setName] = useState(() => {
    try {
      return localStorage.getItem("polytour-name") ?? "";
    } catch {
      return "";
    }
  });
  const [joinCode, setJoinCode] = useState("");
  const [streamer, setStreamer] = useState(() => {
    try {
      return localStorage.getItem("polytour.streamer") === "true";
    } catch {
      return false;
    }
  });
  const streamerRef = useRef(streamer);
  function changeStreamer(enabled: boolean) {
    streamerRef.current = enabled;
    setStreamer(enabled);
    try {
      localStorage.setItem("polytour.streamer", String(enabled));
    } catch {
      // Keep the preference working for this session without browser storage.
    }
  }
  useEffect(() => {
    if (!streamer) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("room");
    if (/^\/rooms\//.test(url.pathname)) url.pathname = "/";
    window.history.replaceState(
      null,
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
  }, [streamer]);
  const [config, setConfig] = useState<RoomConfig>(DEFAULT_CONFIG);
  const [loading, setLoading] = useState(false);
  const entering = useRef(false);
  const [formError, setFormError] = useState<string | null>(null);
  // Null follows the active pawn; an explicit inspection stays pinned.
  const [selected, setSelected] = useState<number | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [homeSettingsTab, setHomeSettingsTab] = useState<SettingsTab | null>(
    null,
  );
  const [copied, setCopied] = useState(false);
  const { boardViewLocked: viewLocked, graphics } = useSettings();
  const [viewResetKey, setViewResetKey] = useState(0);
  const [previewZoomAvailable, setPreviewZoomAvailable] = useState(false);
  function resetBoardView() {
    updateSettings({ boardZoom: BOARD_ZOOM.default });
    setViewResetKey((key) => key + 1);
  }
  // Everyone has the Debug tab; the small badges stay for development and ?debug.
  const badges =
    import.meta.env.DEV ||
    new URLSearchParams(window.location.search).has("debug");
  const { serverState, viewState, reducedMotion } = useDirector();
  const room = useRoom(credentials);
  useGameAudio(deviceSeats(room.lobby, room.you?.seat ?? null));
  // Measuring costs requests, so it only runs while somebody can read it.
  const [debugOpen, setDebugOpen] = useState(false);
  const { setDebugActive } = room;
  const changeDebugOpen = useCallback(
    (open: boolean) => {
      setDebugOpen(open);
      setDebugActive(open);
    },
    [setDebugActive],
  );
  const cloudflarePing = useCloudflarePing(
    badges || debugOpen,
    room.connection,
  );
  const serverConfigKey = room.lobby ? JSON.stringify(room.lobby.config) : null;
  const activePosition = viewState?.players.find(
    (player) => player.seat === viewState.activeSeat,
  )?.position;
  useEffect(() => {
    if (serverConfigKey)
      setConfig(RoomConfigSchema.parse(JSON.parse(serverConfigKey) as unknown));
  }, [serverConfigKey]);
  const settingsDirty =
    serverConfigKey !== null && JSON.stringify(config) !== serverConfigKey;
  // Rules closed while offline cannot be sent yet; they follow the reconnection.
  const rulesWaiting = useRef(false);
  // Play opens an empty lobby; a code joins a friend's room instead.
  async function enter(join = false, target = invitationCode ?? joinCode) {
    if (entering.current) return;
    const cleanName = nameToSend(name);
    const code = target.trim().toUpperCase();
    if (!cleanName) {
      setFormError(
        t(
          "Choisissez un nom pour prendre place sur le plateau.",
          "Enter a player name.",
        ),
      );
      document.getElementById("player-name")?.focus();
      return;
    }
    if (join && !RoomCodeSchema.safeParse(code).success) {
      setFormError(
        t(
          "Le code de salle contient six lettres ou chiffres.",
          "Room codes contain six letters or digits.",
        ),
      );
      return;
    }
    entering.current = true;
    setLoading(true);
    setFormError(null);
    try {
      const entered = await enterRoom(
        cleanName,
        join ? config : { ...config, randomnessMode: "secure" },
        join ? code : undefined,
      );
      try {
        localStorage.setItem("polytour-name", cleanName);
      } catch {
        // Entering a room still works when browser storage is unavailable.
      }
      director.reset(null);
      setCredentials(entered);
      window.history.replaceState(
        null,
        "",
        streamerRef.current
          ? window.location.pathname
          : `${window.location.pathname}?room=${entered.roomCode}`,
      );
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : t(
              "Impossible d’ouvrir la partie. Réessayez.",
              "Could not open the game. Try again.",
            ),
      );
    } finally {
      entering.current = false;
      setLoading(false);
    }
  }
  async function leave(): Promise<boolean> {
    if (!(await room.leave())) return false;
    forgetCredentials();
    setCredentials(null);
    setInvitationCode(null);
    setJoinCode("");
    setFormError(null);
    setConfig((current) => ({ ...current, randomnessMode: "secure" }));
    director.reset(null);
    setSelected(null);
    window.history.replaceState(null, "", window.location.pathname);
    return true;
  }
  // A player whose place was given away comes back like anyone with the code:
  // they watch the match and may ask for another place.
  async function rejoin() {
    if (!credentials) return;
    const code = credentials.roomCode;
    if (nameToSend(name)) return enter(true, code);
    if (await leave()) setInvitationCode(code);
  }
  async function copyRoom() {
    if (!credentials) return;
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}/?room=${credentials.roomCode}`,
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }
  const game = viewState ?? serverState;
  const isGame = credentials && game;
  useEffect(() => {
    if (isGame) setHomeSettingsTab(null);
  }, [isGame]);
  // Room controls stay steady while a quick change awaits its answer: the
  // room hook already drops a second command until the first is answered.
  const roomOffline = room.leaving || room.connection !== "online";
  const starting = room.pendingOp === "start";
  const previewConfig: GameConfig = {
    ...config,
    gameId: "preview",
    boardRule: room.lobby?.boardRule ?? "country",
    economyRule: room.lobby?.economyRule ?? "reference",
    hotelPurchaseRule: room.lobby?.hotelPurchaseRule ?? "staged-hotels",
    sellBackPercent: room.lobby?.sellBackPercent ?? 100,
    worldTourRule: room.lobby?.worldTourRule ?? "free-and-own",
    fourResortRent: room.lobby?.fourResortRent ?? true,
    buildAfterBuyout: room.lobby?.buildAfterBuyout ?? true,
    chanceRule: room.lobby?.chanceRule ?? "reworked",
    resortFestivals: room.lobby ? resortFestivals(room.lobby) : false,
    escapeCard: room.lobby ? room.lobby.escapeCard === true : true,
    startLandingBonus: room.lobby
      ? room.lobby.startLandingBonus === true
      : true,
    startExtraRoll: room.lobby ? room.lobby.startExtraRoll === true : true,
    powerCutLaps: room.lobby
      ? powerCutLaps(room.lobby)
      : CHANCE_AMOUNTS.powerCutLaps,
  };
  const you = room.you?.seat ?? null;
  const leader = you !== null && you === room.lobby?.hostSeat;
  useEffect(() => {
    if (serverConfigKey === null) rulesWaiting.current = false;
    if (!rulesWaiting.current || roomOffline || homeSettingsTab !== null)
      return;
    rulesWaiting.current = false;
    if (leader && settingsDirty) room.settings(config);
  });
  const leaderName = room.lobby?.seats.find(
    (entry) => entry.seat === room.lobby?.hostSeat,
  )?.name;
  const seated =
    room.lobby?.seats.filter((seat) => seat.control !== null).length ?? 0;
  const places = room.lobby?.seats.length ?? ECONOMY.maximumPlayers;
  const tablePawns = useMemo(() => seatedPawns(room.lobby), [room.lobby]);
  return (
    <main
      className={isGame ? "game-shell" : "lobby-shell"}
      data-reduced-motion={reducedMotion}
    >
      <StartOrderMoment />
      {!isGame && (
        <header className="topbar">
          <span className="brand-button">
            <Logo small={Boolean(isGame)} />
          </span>
          <div className="topbar-right">
            {!credentials && (
              <StreamerToggle enabled={streamer} onChange={changeStreamer} />
            )}
            <SoundToggle />
            <button
              type="button"
              className="text-button personal-settings-trigger"
              aria-label={t("Réglages", "Settings")}
              title={t("Réglages", "Settings")}
              aria-haspopup="dialog"
              aria-expanded={homeSettingsTab !== null}
              onClick={() => setHomeSettingsTab("video")}
            >
              <Icon name="settings" size={18} />
              <span>{t("Réglages", "Settings")}</span>
            </button>
            <button
              type="button"
              className="text-button help-button"
              onClick={() => setHelpOpen(true)}
            >
              <Icon name="book" size={18} />
              <span>{t("Comment jouer", "How to play")}</span>
            </button>
            {(credentials || invitationCode !== null) && (
              <ActionButton
                type="button"
                className="text-button"
                disabled={loading || room.leaving}
                onClick={() => void leave()}
              >
                {room.leaving
                  ? t("Départ en cours…", "Leaving…")
                  : t("Quitter", "Leave")}
              </ActionButton>
            )}
          </div>
        </header>
      )}
      {!credentials ? (
        <section
          className={`welcome-grid${invitationCode !== null ? " invitation-entry" : ""}`}
        >
          {invitationCode !== null ? (
            <InvitationEntry
              name={name}
              onName={setName}
              onJoin={() => void enter(true)}
              loading={loading}
              error={formError}
              invalid={invalidInvitation}
            />
          ) : (
            <div className="welcome-copy">
              <span className="travel-stamp">
                <Icon name="people" size={17} />
                {t(
                  "2 à 8 joueurs · amis ou bots",
                  "2-8 players · friends or bots",
                )}
              </span>
              <h1>{t("Nouvelle partie", "New game")}</h1>
              <p className="welcome-intro">
                {t(
                  "Achetez. Construisez. Améliorez. Encaissez.",
                  "Buy. Build. Upgrade. Collect.",
                )}
              </p>
              <div className="welcome-form">
                <label htmlFor="player-name">
                  {t("Votre nom de joueur", "Player name")}
                </label>
                <input
                  id="player-name"
                  value={name}
                  maxLength={24}
                  autoComplete="nickname"
                  placeholder={t("Votre pseudo", "Your nickname")}
                  onChange={(event) => setName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") void enter();
                  }}
                />
                <ActionButton
                  type="button"
                  className="button primary welcome-play"
                  disabled={loading}
                  onClick={() => void enter()}
                >
                  {loading ? (
                    <span className="spinner" />
                  ) : (
                    <Icon name="dice" size={24} />
                  )}
                  {loading
                    ? t("Préparation du salon…", "Preparing the lobby…")
                    : t("Jouer", "Play")}
                  <Icon name="arrow" />
                </ActionButton>
                <div className="join-form">
                  <label htmlFor="room-code">
                    {t("Vous avez un code ?", "Have a room code?")}
                  </label>
                  <div>
                    <input
                      id="room-code"
                      className="code-input"
                      type={streamer ? "password" : "text"}
                      value={joinCode}
                      maxLength={6}
                      placeholder={streamer ? "••••••" : "ABCD23"}
                      autoComplete="off"
                      autoCapitalize="characters"
                      spellCheck={false}
                      onChange={(event) =>
                        setJoinCode(event.target.value.toUpperCase())
                      }
                      onKeyDown={(event) => {
                        if (event.key === "Enter") void enter(true);
                      }}
                    />
                    <ActionButton
                      type="button"
                      className="button ink"
                      disabled={loading}
                      onClick={() => void enter(true)}
                    >
                      {t("Rejoindre", "Join")}
                      <Icon name="arrow" size={18} />
                    </ActionButton>
                  </div>
                </div>
                {formError && (
                  <p className="error-message" role="alert">
                    {formError}
                  </p>
                )}
              </div>
            </div>
          )}
          <div className="welcome-world">
            <div className="welcome-board-preview">
              <SceneBoundary
                onError={() => setPreviewZoomAvailable(false)}
                fallback={
                  <BoardFallback
                    state={null}
                    config={previewConfig}
                    onSelect={setSelected}
                  />
                }
              >
                <Suspense
                  fallback={
                    <div className="scene-loading">
                      <span className="spinner" />
                      {t("Chargement du plateau…", "Loading board…")}
                    </div>
                  }
                >
                  <BoardScene
                    state={null}
                    config={previewConfig}
                    selected={null}
                    onSelect={setSelected}
                    preview
                    viewResetKey={viewResetKey}
                    viewLocked={viewLocked}
                    onWebGlAvailableChange={setPreviewZoomAvailable}
                    graphics={graphics}
                  />
                </Suspense>
              </SceneBoundary>
            </div>
            {invitationCode === null && (
              <div className="welcome-quick-settings">
                <span className="welcome-setup-title">
                  {t("Réglages rapides", "Quick settings")}
                </span>
                <QuickSettings config={config} onChange={setConfig} />
              </div>
            )}
          </div>
        </section>
      ) : !game ? (
        <section className="room-lobby">
          <div className="room-lobby-main">
            <span className="travel-stamp">
              <Icon name="people" size={17} />
              {t("Salle de jeu", "Game room")}
            </span>
            <h1>{t("Joueurs", "Players")}</h1>
            <p className="welcome-intro">
              {t(
                "Avec ce code, un ami prend une place libre, ou celle d’un bot si la salle est pleine. Une personne à côté de vous peut jouer sur ce PC.",
                "With this code, a friend takes an open seat, or a bot’s seat if the room is full. Someone next to you can play on this PC.",
              )}
            </p>
            <div className="room-code-block">
              <div>
                <span>{t("Code de la salle", "Room code")}</span>
                <strong>
                  {streamer
                    ? t("Code masqué", "Code hidden")
                    : credentials.roomCode}
                </strong>
              </div>
              <button
                type="button"
                className="button secondary"
                onClick={() => void copyRoom()}
              >
                <Icon name={copied ? "check" : "copy"} />
                {copied
                  ? t("Lien copié", "Link copied")
                  : t("Copier l’invitation", "Copy invite")}
              </button>
            </div>
            <LobbySeats
              lobby={room.lobby}
              you={you}
              leader={leader}
              disabled={roomOffline}
              pending={room.pending}
              onAddBot={room.addBot}
              onRemoveBot={room.removeBot}
              onBotDifficulty={room.botDifficulty}
              onAddLocal={room.addLocal}
              onRemoveLocal={room.removeLocal}
              onRemovePlayer={room.removePlayer}
              onTransferHost={room.transferHost}
              onPawn={room.choosePawn}
            />
            <WaitingRoom
              lobby={room.lobby}
              leader={leader}
              disabled={roomOffline}
              onAdmit={room.admit}
              onDeny={room.deny}
              onReplaceBot={room.replaceBot}
              onDeclineClaim={room.declineClaim}
            />
            {leader && (
              <>
                <p
                  className="lobby-count"
                  role="status"
                  data-missing={seated < ECONOMY.minimumPlayers || undefined}
                >
                  {seated < ECONOMY.minimumPlayers
                    ? t(
                        "Il faut au moins 2 joueurs : ajoutez un bot ou invitez un ami.",
                        "At least 2 players are needed: add a bot or invite a friend.",
                      )
                    : seated < places
                      ? t(
                          `Partie à ${seated} joueurs. Les places libres resteront vides.`,
                          `${seated}-player game. Open seats will stay empty.`,
                        )
                      : t(
                          `Partie à ${seated} joueurs.`,
                          `${seated}-player game.`,
                        )}
                </p>
                <ActionButton
                  type="button"
                  className="button primary welcome-play"
                  disabledReason={
                    starting
                      ? undefined
                      : roomOffline
                        ? t(
                            "Reconnectez-vous au serveur avant de démarrer.",
                            "Reconnect to the server before starting.",
                          )
                        : settingsDirty
                          ? t(
                              "Les réglages s’enregistrent à la fermeture de leur fenêtre.",
                              "Settings save when their window closes.",
                            )
                          : t(
                              "Ajoutez un bot ou invitez un ami : il faut au moins 2 joueurs.",
                              "Add a bot or invite a friend: at least 2 players are needed.",
                            )
                  }
                  disabled={
                    roomOffline ||
                    starting ||
                    settingsDirty ||
                    seated < ECONOMY.minimumPlayers
                  }
                  onClick={() => room.start(false)}
                >
                  <Icon name="dice" />
                  {starting
                    ? t("Le plateau se prépare…", "Preparing board…")
                    : t("Démarrer la partie", "Start game")}
                  <Icon name="arrow" />
                </ActionButton>
              </>
            )}
            {!leader && you !== null && (
              <p className="waiting-host">
                <span className="spinner" />
                {t(
                  `En attente du démarrage par ${leaderName ?? "le chef de salle"}.`,
                  `Waiting for ${leaderName ?? "the room leader"} to start.`,
                )}
              </p>
            )}
            {you === null && room.you && (
              <WaitingNotice lobby={room.lobby} member={room.you.member} />
            )}
            {leader && (
              <RoomLock
                locked={room.lobby?.locked ?? false}
                pending={room.pending}
                disabled={roomOffline}
                onChange={room.lock}
              />
            )}
            <button
              type="button"
              className="settings-trigger"
              aria-haspopup="dialog"
              aria-expanded={homeSettingsTab === "rules"}
              onClick={() => setHomeSettingsTab("rules")}
            >
              <Icon name="sliders" size={21} />
              <span className="settings-trigger-title">
                {t("Règles de la partie", "Game rules")}
              </span>
              <span className="settings-trigger-hint">
                {leader
                  ? t("Personnaliser", "Customize")
                  : t("Consulter", "View")}
              </span>
              <Icon name="arrow" size={17} />
            </button>
          </div>
          <div className="room-preview">
            <SceneBoundary
              onError={() => setPreviewZoomAvailable(false)}
              fallback={
                <BoardFallback
                  state={null}
                  config={previewConfig}
                  onSelect={setSelected}
                />
              }
            >
              <Suspense
                fallback={
                  <div className="scene-loading">
                    {t("Préparation du plateau…", "Preparing board…")}
                  </div>
                }
              >
                <BoardScene
                  state={null}
                  config={previewConfig}
                  pawns={tablePawns}
                  selected={null}
                  onSelect={setSelected}
                  preview
                  viewResetKey={viewResetKey}
                  viewLocked={viewLocked}
                  onWebGlAvailableChange={setPreviewZoomAvailable}
                  graphics={graphics}
                />
              </Suspense>
            </SceneBoundary>
          </div>
        </section>
      ) : (
        <MatchView
          game={game}
          credentials={credentials}
          room={room}
          config={config}
          selected={selected ?? activePosition ?? null}
          onSelect={setSelected}
          viewResetKey={viewResetKey}
          onViewReset={resetBoardView}
          streamer={streamer}
          onStreamerChange={changeStreamer}
          copied={copied}
          copyRoom={copyRoom}
          onLeave={() => void leave()}
          onHelp={() => setHelpOpen(true)}
          badges={badges}
          cloudflarePing={cloudflarePing}
          onDebugActiveChange={changeDebugOpen}
        />
      )}
      {credentials && !game && (
        <div className="lobby-connection" role="status">
          <span className="connection-dot" data-state={room.connection} />
          {room.connection === "online"
            ? t("Salle connectée", "Room connected")
            : t("Connexion à votre salle…", "Connecting to your room…")}
        </div>
      )}
      {room.error && (
        <div className="network-error" role="alert">
          <span>{room.error}</span>
          {room.connection !== "online" && (
            <ActionButton
              type="button"
              className="text-button"
              onClick={room.dismissed ? () => void leave() : room.reconnect}
              disabled={room.leaving}
              disabledReason={t(
                "Vous quittez la salle. Veuillez patienter.",
                "You are leaving the room. Please wait.",
              )}
            >
              {room.dismissed
                ? t("Retour à l’accueil", "Back to the home screen")
                : t("Reconnecter", "Reconnect")}
            </ActionButton>
          )}
          {/* Without this message, the room behind it looks alive. */}
          {!room.dismissed && (
            <button
              type="button"
              className="icon-button"
              aria-label={t("Fermer le message", "Dismiss message")}
              onClick={room.clearError}
            >
              <Icon name="close" size={18} />
            </button>
          )}
        </div>
      )}
      {room.replacedBy !== null && (
        <SeatGiven
          newcomer={room.replacedBy}
          busy={loading || room.leaving}
          error={formError}
          onRejoin={() => void rejoin()}
          onHome={() => void leave()}
        />
      )}
      <Help
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        mode={config.randomnessMode}
        config={game?.config ?? previewConfig}
      />
      {!isGame && homeSettingsTab !== null && (
        <PauseMenu
          game={null}
          initialSettingsTab={homeSettingsTab}
          mySeats={[]}
          blocked={false}
          solo={false}
          onRequestPause={() => {}}
          onVote={() => {}}
          onResume={() => {}}
          error={null}
          onClose={() => {
            rulesWaiting.current = leader && roomOffline && settingsDirty;
            setHomeSettingsTab(null);
          }}
          onLeave={() => {}}
          onViewReset={resetBoardView}
          zoomAvailable={previewZoomAvailable}
          streamer={streamer}
          onStreamerChange={changeStreamer}
          connection={room.connection}
          ping={cloudflarePing}
          roomDebug={credentials ? room.roomDebug : null}
          ownSeat={room.you?.seat ?? null}
          onDebugActiveChange={changeDebugOpen}
          bank={null}
          rules={
            room.lobby
              ? {
                  config,
                  disabled: !leader || roomOffline,
                  onChange: setConfig,
                  save: leader
                    ? {
                        dirty: settingsDirty,
                        onSave: () => room.settings(config),
                      }
                    : undefined,
                }
              : null
          }
        />
      )}
      {!isGame && (
        <footer className="lobby-footer">
          <span className="lobby-credit">
            <span>{t("Un jeu Rusutsu Studios", "A Rusutsu Studios game")}</span>
            <span aria-hidden="true">-</span>
            <span>{t("Créé par Poli & GJJS", "Made by Poli & GJJS")}</span>
            {badges && (
              <>
                <span aria-hidden="true">-</span>
                <NetworkStatus
                  className="lobby-network"
                  ping={cloudflarePing}
                  onClick={() => setHomeSettingsTab("debug")}
                />
              </>
            )}
          </span>
          <a
            href="https://github.com/Rusutsu-Studios/Polytour/"
            target="_blank"
            rel="noopener"
          >
            {t("Voir sur GitHub", "View on GitHub")}
          </a>
          <Changelog />
        </footer>
      )}
    </main>
  );
}
export default App;
