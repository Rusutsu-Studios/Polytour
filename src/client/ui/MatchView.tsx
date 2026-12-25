import { AnimatePresence, motion } from "motion/react";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { ECONOMY } from "../../shared/board/index.js";
import type { PublicState, Seat } from "../../shared/engine/index.js";
import { legalActions, winningTiles } from "../../shared/engine/index.js";
import type {
  RoomConfig,
  RoomCredentials,
} from "../../shared/protocol/index.js";
import { useDirector } from "../director/director.js";
import { translate as t } from "../i18n.js";
import type { useRoom } from "../net/room.js";
import type { PingState } from "../net/use-cloudflare-ping.js";
import { updateSettings, useSettings } from "../settings/store.js";
import {
  GiveSeat,
  LeaderNews,
  type SeatGift,
  StillHere,
  useSignOfLife,
} from "./AbsentPlayers.js";
import ActionButton from "./ActionButton.js";
import { BoardScene, SceneBoundary, SceneLoading } from "./BoardPreview.js";
import {
  isAbsent,
  ReplacePlayers,
  replaceablePlayers,
  type SeatOffer,
  SeatRequests,
  TakeBotSeat,
} from "./BotTakeover.js";
import { boardPickActions, boardPickKey, isBoardPick } from "./board-pick.js";
import CardMoment from "./CardMoment.js";
import ChampionshipChip from "./Championship.js";
import CityCard from "./CityCard.js";
import DecisionPanel from "./DecisionPanel.js";
import DecisionWatch from "./DecisionWatch.js";
import { eventText } from "./game-log.js";
import Icon from "./Icon.js";
import MatchFallback from "./MatchFallback.js";
import MatchNews from "./MatchNews.js";
import MatchResults from "./MatchResults.js";
import type { MatchClockState } from "./match-clock.js";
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
import Scoreboard from "./Scoreboard.js";
import SoundToggle from "./SoundToggle.js";
import { sellsTogether, toggleSale } from "./sale-selection.js";
import { useSeatPawns } from "./seat-pawns.js";
import { loadBoardSpots } from "./useBoardFocus.js";
import { useMoneyMoves } from "./useMoneyMoves.js";
import { useSpotlight } from "./useSpotlight.js";
import "./MatchView.css";
import "./ToolDrawer.css";

// Listed here, so that the first page never carries their addresses.
export { MATCH_PICTURES } from "./match-pictures.js";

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
    boardCenter,
    graphics,
  } = useSettings();
  const [boardDraws3D, setBoardDraws3D] = useState(false);
  const boardZoomAvailable = boardDraws3D && graphics !== "toaster";
  const { serverState, busy, starterHidden, history, reducedMotion } =
    useDirector();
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
  const [boardOf, setBoardOf] = useState<string | null>(null);
  const boardShown = boardOf === game.gameId;
  const [saleSelection, setSaleSelection] = useState<{
    gameId: string;
    pending: PublicState["pending"];
    tiles: readonly number[];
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
  const won = useMemo(
    () => (ended && game.result ? winningTiles(game, game.result) : []),
    [ended, game],
  );
  // The spaces that won stand out on the finished board.
  const lit = boardShown && won.length > 0 ? won : null;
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
  // The room paused by itself, while this player was away too.
  const unattended =
    authoritative.pause?.kind === "paused" &&
    authoritative.pause.unattended === true;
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
  // Comes after the effect above, which would take a menu that is not open yet
  // for one that was just closed.
  useEffect(() => {
    if (!pauseAnnouncement || (solo && !unattended)) return;
    if (solo) soloMenuPause.current = true;
    setTool(null);
    setInspectorOpen(false);
    setPauseSettingsTab(undefined);
    setPauseOpen(true);
  }, [pauseAnnouncement, solo, unattended]);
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
  const pawns = useSeatPawns();
  const seats = game.players.map((player) => player.seat);
  // More than the standard table: two smaller sets share a corner.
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
        disabled={room.connection !== "online"}
        pending={room.pending}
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
  // On the finished board only a space being read is framed.
  const decisionSelected =
    salePending || (ended && !inspectorOpen) ? null : selected;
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
  const { spotlight, pinned, hover, pin } = useSpotlight(
    game,
    salePending !== null || picking || ended,
  );
  const pending = authoritative.pending;
  // Your own choice already has the place where the question goes.
  const ownChoice = pending !== null && mySeats.includes(pending.seat);
  // A tray has a title to ask beside: the bar stands over what is chosen.
  const ownTray = ownChoice && pending.kind !== "roll";
  const stillHere = askStillHere && own !== null && (
    <StillHere
      seat={own}
      absent={thoughtGone}
      tag={ownChoice}
      onHere={room.here}
    />
  );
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
  // biome-ignore lint/correctness/useExhaustiveDependencies: a player may ask for the 3D board later.
  useEffect(() => {
    void loadBoardSpots();
  }, [graphics]);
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
  const flatBoard = (
    <MatchFallback
      state={game}
      onSelect={selectOnBoard}
      targets={pickTargets}
      picked={picked}
      saleTargets={salePending ? saleTargets : undefined}
      saleSelected={saleSelected}
      saleBlocked={saleBlocked}
      won={lit}
      spotlight={spotlight}
    />
  );
  return (
    <>
      <div className="board-stage" inert={podium}>
        {/* Under the board until it is drawn, not only until it is fetched. */}
        <SceneLoading />
        {graphics === "toaster" ? (
          flatBoard
        ) : (
          <SceneBoundary
            onError={() => setBoardDraws3D(false)}
            fallback={flatBoard}
          >
            <Suspense fallback={null}>
              <BoardScene
                state={game}
                pawns={pawns}
                seatsHere={mySeats}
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
                onWebGlAvailableChange={setBoardDraws3D}
                graphics={graphics}
                center={boardCenter}
                saleSeat={salePending ? salePending.seat : undefined}
                saleSelected={saleSelected}
                saleBlocked={saleBlocked}
                won={lit}
                spotlight={spotlight}
              />
            </Suspense>
          </SceneBoundary>
        )}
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
              won={won}
              config={game.config}
              board={boardShown}
              onBoard={(shown) => setBoardOf(shown ? game.gameId : null)}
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
            {own === null &&
              (admitted && room.lobby && member !== null ? (
                <TakeBotSeat
                  lobby={room.lobby}
                  member={member}
                  state={authoritative}
                  pawns={pawns}
                  disabled={room.connection !== "online" || room.leaving}
                  pending={room.pending}
                  obscured={tool !== null || inspectorOpen}
                  onClaim={room.claimSeat}
                />
              ) : (
                <div className="spectator-note">
                  <WaitingNotice lobby={room.lobby} member={member} />
                </div>
              ))}
            {!ownChoice && stillHere}
            {watchedPending && !stillHere && (
              <DecisionWatch
                state={authoritative}
                pending={watchedPending}
                tile={watchedTile}
                pawns={pawns}
              />
            )}
            <DecisionPanel
              place={answerRef}
              question={ownTray && stillHere}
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

      <CardMoment obscured={pauseOpen} seats={mySeats} />

      <Scoreboard
        game={game}
        clock={clock}
        ended={ended}
        connection={room.connection}
        question={ownChoice && !ownTray && stillHere}
        onPauseMenu={() => openPauseMenu()}
        championship={
          !ended && (
            <ChampionshipChip
              state={game}
              disabled={pickTargets !== null || salePending !== null}
              onInspect={inspectTile}
            />
          )
        }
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
          <Icon name="people" size={24} />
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

      <div className="match-alerts">
        {!pauseOpen && tool !== "room" && seatRequests}
        <LeaderNews lobby={room.lobby} own={own} pawns={pawns} />
        <MatchNews own={own} pawns={pawns} />
      </div>

      <section
        className="player-roster"
        data-crowded={crowded}
        aria-label={t("Joueurs de la partie", "Players")}
      >
        {game.players.map((player) => {
          const onDevice = mySeats.includes(player.seat);
          const gone = absent.some((entry) => entry.seat === player.seat);
          return (
            <PlayerHud
              key={player.seat}
              player={player}
              game={game}
              seats={seats}
              active={
                !starterHidden &&
                decidingSeat === player.seat &&
                game.status === "active"
              }
              own={player.seat === own}
              shared={sharedScreen}
              onDevice={onDevice}
              online={
                room.lobby?.seats.find((entry) => entry.seat === player.seat)
                  ?.online ?? false
              }
              gone={gone}
              swap={
                !leader || onDevice
                  ? null
                  : gone
                    ? "absent"
                    : replaceable.some((entry) => entry.seat === player.seat)
                      ? "bot"
                      : null
              }
              swapOpen={tool === "room"}
              onSwap={(button) => {
                if (gone) replaceAbsent(player.seat, player.name, button);
                else showTool("room", button);
              }}
              spotlit={pinned === player.seat}
              onSpotlight={hover}
              onPinSpotlight={pin}
              pausedAt={pausedAt}
              moves={moves}
            />
          );
        })}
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
                lastRoll={game.lastRoll}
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
                    places={replaceable}
                    leader={leader}
                    disabled={room.connection !== "online"}
                    pending={room.pending}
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
                      disabled={room.connection !== "online"}
                      pending={room.pending}
                      onLocal={(seat, name) => give(null, name, seat)}
                    />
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
          disabled={room.connection !== "online"}
          pending={room.pending}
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
