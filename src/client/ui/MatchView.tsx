import { AnimatePresence, motion } from "motion/react";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import type { PublicState } from "../../shared/engine/index.js";
import { legalActions } from "../../shared/engine/index.js";
import type {
  RoomConfig,
  RoomCredentials,
} from "../../shared/protocol/index.js";
import { useDirector } from "../director/director.js";
import { translate as t } from "../i18n.js";
import type { useRoom } from "../net/room.js";
import type { PingState } from "../net/use-cloudflare-ping.js";
import { updateSettings, useSettings } from "../settings/store.js";
import ActionButton from "./ActionButton.js";
import BoardFallback from "./BoardFallback.js";
import { BoardScene, SceneBoundary, SceneLoading } from "./BoardPreview.js";
import { boardPickActions, boardPickKey, isBoardPick } from "./board-pick.js";
import CardMoment from "./CardMoment.js";
import CityCard from "./CityCard.js";
import DecisionPanel from "./DecisionPanel.js";
import { eventText } from "./game-log.js";
import Icon from "./Icon.js";
import MatchResults from "./MatchResults.js";
import NetworkStatus from "./NetworkStatus.js";
import PauseMenu, { type SettingsTab } from "./PauseMenu.js";
import PlayerHud from "./PlayerHud.js";
import RandomnessPanel from "./RandomnessPanel.js";
import {
  deviceSeats,
  ReturnToLobby,
  RoomLeaderPicker,
  RoomLock,
  WaitingNotice,
  WaitingRoom,
} from "./RoomPeople.js";
import RuinBanner from "./RuinBanner.js";
import Scoreboard from "./Scoreboard.js";
import SoundToggle from "./SoundToggle.js";
import { loadBoardSpots } from "./useBoardFocus.js";
import { useMoneyMoves } from "./useMoneyMoves.js";
import "./MatchView.css";
import "./ToolDrawer.css";

type GameTool = "journal" | "proof" | "room" | null;

/**
 * The board fills the screen and the interface keeps to its edges: players in
 * the corners, clock and tools at the top, the current action at the bottom.
 */
export default function MatchView({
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
  debug,
  cloudflarePing,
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
  debug: boolean;
  cloudflarePing: PingState;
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
  const [inspectorOpen, setInspectorOpen] = useState(false);
  // The finished board stays one click away behind the podium.
  const [boardShown, setBoardShown] = useState(false);
  const [saleSelection, setSaleSelection] = useState<{
    gameId: string;
    pending: PublicState["pending"];
    tile: number;
  } | null>(null);
  const moves = useMoneyMoves();
  const overlayTrigger = useRef<HTMLButtonElement | null>(null);
  const toolRef = useRef<HTMLElement | null>(null);
  const answerRef = useRef<HTMLDivElement | null>(null);
  const decidingSeat = game.pending?.seat ?? game.activeSeat;
  const authoritative = serverState ?? game;
  // Nothing is left to play: the podium stands over the board, or beside it.
  const ended = game.status === "finished" && game.result !== null && !busy;
  const podium = ended && !boardShown;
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
        // Our own resume: its answer must not close a menu reopened meanwhile.
        soloObservedPause.current = false;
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
  const leader = own !== null && own === room.lobby?.hostSeat;
  const leaderName = room.lobby?.seats.find(
    (entry) => entry.seat === room.lobby?.hostSeat,
  )?.name;
  const askingToJoin = leader
    ? (room.lobby?.waiting.filter((member) => !member.approved).length ?? 0)
    : 0;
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
    saleSelection.pending === salePending &&
    saleTargets.includes(saleSelection.tile)
      ? saleSelection.tile
      : null;
  const decisionSelected = salePending ? saleSelected : selected;
  // Travel, festival and card choices are answered by clicking the board.
  const decisionState = serverState ?? game;
  const picking =
    pausedAt === null &&
    !busy &&
    controlSeat !== null &&
    (room.randomness === null || room.randomness.status === "resolved") &&
    decisionState.status === "active" &&
    decisionState.pending?.seat === controlSeat &&
    !ownPlayer?.bankrupt &&
    isBoardPick(decisionState);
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
        tile,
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
  useEffect(() => {
    setSaleSelection((previous) =>
      previous &&
      (previous.gameId !== authoritative.gameId ||
        previous.pending !== salePending ||
        room.connection !== "online" ||
        busy)
        ? null
        : previous,
    );
  }, [authoritative.gameId, salePending, room.connection, busy]);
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
    void loadBoardSpots();
  }, []);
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
        {/* Under the board until it is drawn, not only until it is fetched. */}
        <SceneLoading />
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
          <Suspense fallback={null}>
            <BoardScene
              state={game}
              selected={decisionSelected}
              onSelect={selectOnBoard}
              targets={pickTargets}
              picked={picked}
              pickKey={pickKey}
              pickSeat={controlSeat ?? undefined}
              zoom={zoom}
              onZoom={(next) => updateSettings({ boardZoom: next })}
              viewResetKey={viewResetKey}
              viewLocked={viewLocked}
              interactiveZoom
              onWebGlAvailableChange={setBoardZoomAvailable}
              graphics={graphics}
              saleSeat={salePending ? salePending.seat : undefined}
              saleBlocked={saleBlocked}
            />
          </Suspense>
        </SceneBoundary>
      </div>

      {/* Next to the board in the page as well: one Tab from the lots to the
          answer, and none through the tools. */}
      <AnimatePresence mode="wait">
        {ended && game.result ? (
          <motion.section
            key="finished"
            className="match-end-panel"
            aria-labelledby={podium ? "winner-heading" : undefined}
            aria-label={podium ? undefined : t("Fin de partie", "Match over")}
            initial={reducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: reducedMotion ? 0 : 0.2 }}
          >
            <MatchResults
              reducedMotion={reducedMotion}
              players={game.players}
              result={game.result}
              board={boardShown}
              onBoard={setBoardShown}
              leader={leader}
              leaderName={leaderName}
              disabled={room.connection !== "online"}
              pending={room.pending}
              onLobby={room.returnToLobby}
              onLeave={onLeave}
              onJournal={(button) => showTool("journal", button)}
              leaving={room.leaving}
            />
          </motion.section>
        ) : (
          <motion.div
            key="decision"
            ref={answerRef}
            className="contextual-action"
            role="group"
            aria-label={t("Décision en cours", "Current decision")}
            // Where the focus of a keyboard player waits between two answers.
            tabIndex={-1}
            data-sale={Boolean(salePending && !busy)}
            initial={false}
            animate={{ opacity: 1 }}
          >
            {own === null && (
              <div className="spectator-note">
                <WaitingNotice
                  lobby={room.lobby}
                  member={room.you?.member ?? null}
                />
              </div>
            )}
            <DecisionPanel
              place={answerRef}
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
              onSelect={salePending ? inspectTile : onSelect}
              picked={picked}
              onPick={choosePick}
            />
          </motion.div>
        )}
      </AnimatePresence>

      <RuinBanner />
      <CardMoment obscured={pauseOpen} seats={mySeats} />

      <Scoreboard
        game={game}
        deadline={authoritative.matchDeadline}
        finished={authoritative.status === "finished"}
        ended={ended}
        pausedAt={pausedAt}
        connection={room.connection}
        onPauseMenu={() => openPauseMenu()}
      >
        <SoundToggle compact />
        {/* These four are about the board, which the podium hides. */}
        {!podium && (
          <>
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
              <Icon name="target" size={24} />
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
              <Icon name="journal" size={24} />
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
                size={24}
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
              <Icon name="sliders" size={24} />
            </button>
          </>
        )}
        <button
          type="button"
          className="game-tool-button"
          aria-label={
            askingToJoin
              ? t(
                  `Inviter des joueurs · ${askingToJoin} demande${askingToJoin > 1 ? "s" : ""} d’entrée`,
                  `Invite players · ${askingToJoin} asking to join`,
                )
              : t("Inviter des joueurs", "Invite players")
          }
          title={t("Inviter des joueurs", "Invite players")}
          aria-expanded={tool === "room"}
          onClick={(event) => showTool("room", event.currentTarget)}
        >
          <Icon name="people" size={24} />
          {askingToJoin > 0 && (
            <span className="tool-badge" aria-hidden="true">
              {askingToJoin}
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
          <Icon name="book" size={24} />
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
          <Icon name="pause" size={24} />
        </button>
      </Scoreboard>

      <section
        className="player-roster"
        aria-label={t("Joueurs de la partie", "Players")}
      >
        {game.players.map((player) => (
          <PlayerHud
            key={player.seat}
            player={player}
            game={game}
            active={decidingSeat === player.seat && game.status === "active"}
            own={player.seat === own}
            onDevice={mySeats.includes(player.seat)}
            online={
              room.lobby?.seats.find((entry) => entry.seat === player.seat)
                ?.online ?? false
            }
            pausedAt={pausedAt}
            moves={moves}
          />
        ))}
      </section>

      <AnimatePresence>
        {inspectorOpen && (
          <CityCard
            key="city-card"
            state={game}
            seat={controlSeat}
            selected={selected}
            onClose={closeTools}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {tool && (
          <motion.section
            id="game-tool-panel"
            ref={toolRef}
            key={tool}
            className={`tool-drawer tool-drawer--${tool}`}
            aria-labelledby="tool-title"
            initial={reducedMotion ? false : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, pointerEvents: "none" }}
            transition={{ duration: reducedMotion ? 0 : 0.2 }}
          >
            {tool === "journal" && (
              <span className="journal-rings" aria-hidden="true">
                {[1, 2, 3, 4, 5, 6, 7].map((ring) => (
                  <i key={ring} />
                ))}
              </span>
            )}
            <div className="tool-drawer-head">
              <h2 id="tool-title">{toolsTitle}</h2>
              <button
                type="button"
                className="icon-button"
                aria-label={t("Fermer les outils", "Close tools")}
                onClick={closeTools}
              >
                <Icon name="close" size={20} />
              </button>
            </div>
            {tool === "journal" && (
              <div className="journal" tabIndex={-1}>
                <ol>
                  {journalEntries.map((item) => (
                    <li key={item.key}>{item.content}</li>
                  ))}
                </ol>
                {journalEntries.length === 0 && (
                  <p className="journal-empty">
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
                lastRoll={game.lastRoll?.dice ?? null}
                onHelp={() => {
                  closeTools();
                  onHelp();
                }}
              />
            )}
            {tool === "room" && (
              <div className="room-tool">
                <div>
                  <div className="room-tool-code">
                    <span>{t("Code de votre salle", "Room code")}</span>
                    <strong>
                      {streamer
                        ? t("Code masqué", "Code hidden")
                        : credentials.roomCode}
                    </strong>
                    <button
                      type="button"
                      className="button ink"
                      onClick={() => void copyRoom()}
                    >
                      <Icon name={copied ? "check" : "copy"} size={20} />
                      {copied
                        ? t("Invitation copiée", "Invite copied")
                        : t("Copier l’invitation", "Copy invite")}
                    </button>
                  </div>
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
                        pending={room.pending}
                        onConfirm={() => {
                          closeTools();
                          room.returnToLobby();
                        }}
                      />
                    </div>
                  ) : (
                    <p className="leader-note">
                      <Icon name="crown" size={20} />
                      {t(
                        `Chef de salle : ${leaderName ?? "-"}`,
                        `Room leader: ${leaderName ?? "-"}`,
                      )}
                    </p>
                  )}
                </div>
                <div className="room-tool-people">
                  <WaitingRoom
                    lobby={room.lobby}
                    // The match knows the real bots: a seat a bot only covers
                    // for an absent person stays theirs.
                    bots={
                      authoritative.status === "active"
                        ? authoritative.players.filter(
                            (player) =>
                              player.control === "bot" && !player.bankrupt,
                          )
                        : []
                    }
                    leader={leader}
                    disabled={room.connection !== "online"}
                    pending={room.pending}
                    onAdmit={room.admit}
                    onDeny={room.deny}
                    onReplaceBot={room.replaceBot}
                  />
                  {room.lobby && (
                    <RoomLeaderPicker
                      lobby={room.lobby}
                      leader={leader}
                      disabled={room.leaving || room.connection !== "online"}
                      pending={room.pending}
                      onTransferHost={room.transferHost}
                    />
                  )}
                </div>
              </div>
            )}
          </motion.section>
        )}
      </AnimatePresence>

      {debug && (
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
          debugAvailable={debug}
          connection={room.connection}
          ping={cloudflarePing}
          roomDebug={room.roomDebug}
          ownSeat={own}
          onDebugActiveChange={room.setDebugActive}
          bank={{
            received: authoritative.bankReceived,
            paidOut: authoritative.bankPaidOut,
            balance: authoritative.bankReceived - authoritative.bankPaidOut,
          }}
        />
      )}
      {debug && (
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
