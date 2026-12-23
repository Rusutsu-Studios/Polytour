import { AnimatePresence, motion } from "motion/react";
import {
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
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
import BoardFallback from "./BoardFallback.js";
import { BoardScene, SceneBoundary, SceneLoading } from "./BoardPreview.js";
import { boardPickActions, boardPickKey, isBoardPick } from "./board-pick.js";
import CardMoment from "./CardMoment.js";
import CityCard from "./CityCard.js";
import DecisionPanel from "./DecisionPanel.js";
import { decisionKey } from "./decision-copy.js";
import { useKeptFocus } from "./focus.js";
import GameLog from "./GameLog.js";
import Icon from "./Icon.js";
import MatchClock from "./MatchClock.js";
import MatchResults from "./MatchResults.js";
import NetworkStatus from "./NetworkStatus.js";
import PauseMenu, { type SettingsTab } from "./PauseMenu.js";
import { useSheetSide } from "./PlaceSheet.js";
import PlayerLine from "./PlayerLine.js";
import { pressBoard } from "./press-beside.js";
import RandomnessPanel from "./RandomnessPanel.js";
import {
  deviceSeats,
  ReturnToLobby,
  RoomLeaderPicker,
  RoomLock,
  WaitingNotice,
  WaitingRoom,
} from "./RoomPeople.js";
import type { StartPhase } from "./StartOrderMoment.js";
import type { SheetDock } from "./sheet-dock.js";
import ToolDrawer from "./ToolDrawer.js";
import ToolRail, { type GameTool } from "./ToolRail.js";
import { useHeldDock } from "./use-held-dock.js";
import { useSeatAccent } from "./use-seat-accent.js";
import "./MatchView.css";

/**
 * The board is the page. Around it: the players on one line above, the tools
 * on a rail at the left, and the current action at the lower centre.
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
  startPhase,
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
  /** Who starts is still being drawn, or shown over the board. */
  startPhase: StartPhase;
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
  const [saleSelection, setSaleSelection] = useState<{
    gameId: string;
    pending: PublicState["pending"];
    tile: number;
  } | null>(null);
  const [decisionDock, setDecisionDock] = useState<SheetDock | null>(null);
  const [setAside, setSetAside] = useState<string | null>(null);
  const overlayTrigger = useRef<HTMLButtonElement | null>(null);
  const spacePressed = useRef(false);
  useKeptFocus();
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
  // On a shared screen the interface wears the colour of whoever plays on the
  // board, never of the player the server is already waiting for.
  const shownSeat = game.pending?.seat ?? game.activeSeat;
  useSeatAccent(
    sharedScreen && startPhase === "drawing"
      ? null
      : mySeats.includes(shownSeat)
        ? shownSeat
        : own,
  );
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
  const inspected =
    selected ??
    game.players.find((player) => player.seat === game.activeSeat)?.position ??
    0;
  const inspectorSide = useSheetSide(inspected, String(inspectorOpen));
  const decisionState = serverState ?? game;
  // The board makes room for the largest sheet: a decision about a place, the
  // space being read, a tool beside the rail, then a sheet in the corner.
  const decisionCovers = decisionDock !== null && !decisionDock.compact;
  const reading = !decisionCovers && (inspectorOpen || tool !== null);
  const dockSide = decisionCovers
    ? decisionDock.side
    : inspectorOpen
      ? inspectorSide
      : tool
        ? "left"
        : decisionDock?.side;
  const dockCompact = !decisionCovers && !reading;
  const { pending } = decisionState;
  const decidingPosition = game.players.find(
    (player) => player.seat === pending?.seat,
  )?.position;
  // A close view of the board still shows the space the open sheet is about.
  const focus = decisionCovers
    ? pending && "tile" in pending
      ? (pending.tile ?? null)
      : (decidingPosition ?? null)
    : inspectorOpen
      ? inspected
      : null;
  const wantedDock = useMemo(
    () => (dockSide ? { side: dockSide, compact: dockCompact, focus } : null),
    [dockSide, dockCompact, focus],
  );
  const dock = useHeldDock(
    wantedDock,
    {
      moving: busy || room.pending,
      covered: pauseOpen || pausedAt !== null,
      playsHere:
        decisionState.status === "active" &&
        mySeats.includes(pending?.seat ?? decisionState.activeSeat),
      rolls: pending?.kind === "roll",
      setAside:
        pending !== null &&
        pending.kind !== "roll" &&
        mySeats.includes(pending.seat),
    },
    reading,
  );
  // Travel, festival and card choices are answered by clicking the board.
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
  const toolsTitle =
    tool === "journal"
      ? t("Carnet de voyage", "Game log")
      : tool === "proof"
        ? config.randomnessMode === "drand"
          ? t("Dés et preuve", "Dice and proof")
          : t("À propos des dés", "About the dice")
        : t("Votre salle", "Your room");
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
    // Another space is looked at beside a decision: that one waits meanwhile.
    if (decisionCovers) setSetAside(decisionKey(decisionState));
    onSelect(tile);
    setInspectorOpen(true);
    setTool(null);
  }
  function choosePick(tile: number) {
    if (!saleBlocked && pickTargets?.includes(tile))
      setPick({ key: pickKey, tile, pending: decisionState.pending });
  }
  function selectOnBoard(tile: number) {
    spacePressed.current = true;
    // While choosing, other spaces are inert so a misclick never opens a panel.
    if (pickTargets) choosePick(tile);
    else inspectTile(tile);
  }
  /** Beside a card being read, all that is in sight answers the first press. */
  function pressBesideCard(x: number, y: number) {
    spacePressed.current = false;
    pressBoard(x, y);
    if (spacePressed.current) return;
    flushSync(closeTools);
    document.elementFromPoint(x, y)?.closest("button")?.click();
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
  // A place being read gives way to the place being decided.
  useLayoutEffect(() => {
    if (decisionCovers) setInspectorOpen(false);
  }, [decisionCovers]);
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
          <Suspense fallback={<SceneLoading />}>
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
              dock={dock}
              saleSeat={salePending ? salePending.seat : undefined}
              saleBlocked={saleBlocked}
            />
          </Suspense>
        </SceneBoundary>
      </div>

      <CardMoment obscured={pauseOpen} seats={mySeats} />

      <header className="match-topbar">
        <div className="match-time">
          {game.config.timeLimitMinutes === null && (
            <span
              className="match-clock"
              role="img"
              aria-label={t("Durée illimitée", "Unlimited duration")}
              title={t("Durée illimitée", "Unlimited duration")}
            >
              ∞
            </span>
          )}
          <MatchClock
            deadline={authoritative.matchDeadline}
            finished={authoritative.status === "finished"}
            pausedAt={pausedAt}
          />
          {game.config.timeLimitMinutes !== null &&
            game.config.roundLimit < 10_000 && (
              <span>
                {t(
                  `Manche ${game.round}/${game.config.roundLimit}`,
                  `Round ${game.round}/${game.config.roundLimit}`,
                )}
              </span>
            )}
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

      <PlayerLine
        game={game}
        lobby={room.lobby}
        own={own}
        mySeats={mySeats}
        pausedAt={pausedAt}
        startHidden={startPhase !== null}
      />

      <ToolRail
        open={tool}
        zoomAvailable={boardZoomAvailable}
        verifiable={config.randomnessMode === "drand"}
        verified={room.randomness?.proof?.verified === true}
        askingToJoin={askingToJoin}
        menuOpen={pauseOpen}
        onViewReset={onViewReset}
        onTool={showTool}
        onRules={(trigger) => openPauseMenu("rules", false, trigger)}
        onHelp={onHelp}
        onMenu={() => openPauseMenu()}
      />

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
              result={game.result}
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
            className="contextual-action"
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
              offline={room.connection !== "online"}
              randomness={room.randomness}
              obscured={pauseOpen || pausedAt !== null}
              selected={saleSelected}
              picked={picked}
              onPick={choosePick}
              dockedSide={dock?.side ?? null}
              startHidden={startPhase !== null}
              onDock={setDecisionDock}
              setAside={setAside}
              onSetAside={setSetAside}
              onPressBeside={pressBoard}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {inspectorOpen && (
        <CityCard
          key={inspectorSide}
          state={game}
          seat={controlSeat}
          index={inspected}
          side={inspectorSide}
          onClose={closeTools}
          onPressBeside={pressBesideCard}
        />
      )}
      {tool && (
        <ToolDrawer
          tool={tool}
          title={toolsTitle}
          covered={decisionCovers}
          onClose={closeTools}
        >
          {tool === "journal" && (
            <GameLog history={history} state={game} ownPlayer={ownPlayer} />
          )}
          {tool === "proof" && (
            <RandomnessPanel
              value={room.randomness}
              mode={config.randomnessMode}
              onHelp={() => {
                closeTools();
                onHelp();
              }}
            />
          )}
          {tool === "room" && (
            <div className="room-tool">
              <span className="field-label">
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
                  disabled={room.leaving || room.connection !== "online"}
                  pending={room.pending}
                  onTransferHost={room.transferHost}
                />
              )}
            </div>
          )}
        </ToolDrawer>
      )}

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
