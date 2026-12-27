import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CHANCE_AMOUNTS } from "../shared/board/index.js";
import type { GameConfig } from "../shared/engine/index.js";
import {
  powerCutLaps,
  resortFestivals,
  shieldRule,
} from "../shared/engine/index.js";
import type { RoomConfig, RoomCredentials } from "../shared/protocol/index.js";
import {
  nameToSend,
  newRoomConfig,
  RoomCodeSchema,
  RoomConfigSchema,
} from "../shared/protocol/index.js";
import { useGameAudio } from "./audio/useGameAudio.js";
import { BOARD_ZOOM } from "./board-view.js";
import { director, useDirector } from "./director/director.js";
import {
  type Display,
  isHandheld,
  isPhone,
  readArrival,
  readDisplay,
  saveDisplay,
} from "./display.js";
import { translate as t, useLocale } from "./i18n.js";
import {
  enterAsScreen,
  enterByLink,
  enterRoom,
  forgetCredentials,
  keepCredentials,
  readCredentials,
  useRoom,
} from "./net/room.js";
import { RoomRequestError } from "./net/room-response.js";
import { noteController, ownSeat } from "./net/saved-seats.js";
import { useCloudflarePing } from "./net/use-cloudflare-ping.js";
import { useSeatOffer } from "./net/use-seat-offer.js";
import {
  loadMatchView,
  matchFilesLost,
  preloadMatch,
  preloadSounds,
} from "./preload.js";
import { updateSettings, useSettings } from "./settings/store.js";
import { SeatGiven } from "./ui/AbsentPlayers.js";
import AppFooter from "./ui/AppFooter.js";
import AppHeader from "./ui/AppHeader.js";
import BoardCenterPicker from "./ui/BoardCenterPicker.js";
import BoardPreview, { SceneLoading, SceneLost } from "./ui/BoardPreview.js";
import ControllerPace from "./ui/controller/ControllerPace.js";
import DevicesButton from "./ui/DevicesPanel.js";
import { useClosedDoor } from "./ui/door.js";
import Help from "./ui/Help.js";
import Home from "./ui/Home.js";
import InvitationEntry from "./ui/InvitationEntry.js";
import Lobby from "./ui/Lobby.js";
import NetworkError from "./ui/NetworkError.js";
import PauseMenu, { type SettingsTab } from "./ui/PauseMenu.js";
import ResumeOffer from "./ui/ResumeOffer.js";
import { deviceSeats } from "./ui/RoomPeople.js";
import StartOrderMoment from "./ui/StartOrderMoment.js";
import { SeatPawns } from "./ui/seat-pawns.js";
import { seatedPawns, seatPawns } from "./ui/table.js";
import TvDoor from "./ui/tv/TvDoor.js";
import TvEntry from "./ui/tv/TvEntry.js";
import TvLink from "./ui/tv/TvLink.js";
import TvLobby from "./ui/tv/TvLobby.js";
import TvProblem from "./ui/tv/TvProblem.js";
import { useTelevision } from "./ui/tv/useTelevision.js";
import { useWakeLock } from "./useWakeLock.js";
import "./ui/phone.css";

/** What went wrong on the first page, and which of its two forms says so. */
type FormError = { from: "play" | "join"; message: string };

type MatchModule = typeof import("./ui/MatchView.js");

/**
 * The match's own interface stays out of the first page, which is drawn sooner
 * without it. `preloadMatch` fetches it behind that page, so it is usually there
 * when a player takes a seat. When a file could not be fetched, a match that
 * starts opens the page again, once: the network is back, since the match just
 * came through it, and the seat is kept. After that, the player decides.
 */
function useMatchView(
  seated: boolean,
  started: boolean,
): { view: MatchModule | null; lost: boolean } {
  const [view, setView] = useState<MatchModule | null>(null);
  const [lost, setLost] = useState(false);
  useEffect(() => {
    if (view || !seated) return;
    let current = true;
    loadMatchView().then(
      (module) => {
        if (current) setView(module);
      },
      () => {
        if (current && started && !reloadOnce()) setLost(true);
      },
    );
    return () => {
      current = false;
    };
  }, [view, seated, started]);
  useEffect(() => {
    if (!view || !started) return;
    // Without them the match can be played, but silent or without buildings.
    if (matchFilesLost()) reloadOnce();
    else reloaded(false);
  }, [view, started]);
  return { view, lost };
}

/** Opens the page again, unless this tab already did it for the same reason. */
function reloadOnce(): boolean {
  if (reloaded() || !reloaded(true)) return false;
  window.location.reload();
  return true;
}

/** Reads, or writes, whether this tab already opened its page again. */
function reloaded(value?: boolean): boolean {
  const key = "polytour.match-reloaded";
  try {
    if (value === true) sessionStorage.setItem(key, "true");
    if (value === false) sessionStorage.removeItem(key);
    return sessionStorage.getItem(key) === "true";
  } catch {
    return false;
  }
}

function App() {
  useLocale();
  const [arrival] = useState(() => readArrival(window.location));
  const [invitationCode, setInvitationCode] = useState(arrival.room);
  const invalidInvitation =
    invitationCode !== null &&
    !RoomCodeSchema.safeParse(invitationCode).success;
  const [credentials, setCredentials] = useState<RoomCredentials | null>(() => {
    const saved = readCredentials();
    // A code just scanned to add this device comes before an older place.
    if (arrival.link && !invalidInvitation) return null;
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
  // A television that lost its room still has its code in the address.
  const [joinCode, setJoinCode] = useState(
    arrival.tv && !invalidInvitation ? (arrival.room ?? "") : "",
  );
  const [streamer, setStreamer] = useState(() => {
    try {
      return localStorage.getItem("polytour.streamer") === "true";
    } catch {
      return false;
    }
  });
  const streamerRef = useRef(streamer);
  function keepStreamer(enabled: boolean) {
    streamerRef.current = enabled;
    setStreamer(enabled);
    try {
      localStorage.setItem("polytour.streamer", String(enabled));
    } catch {
      // Keep the preference working for this session without browser storage.
    }
  }
  const [config, setConfig] = useState<RoomConfig>(() =>
    newRoomConfig(arrival.tv),
  );
  const [loading, setLoading] = useState(false);
  const entering = useRef(false);
  const [formError, setFormError] = useState<FormError | null>(null);
  // Null follows the active pawn; an explicit inspection stays pinned.
  const [selected, setSelected] = useState<number | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [homeSettingsTab, setHomeSettingsTab] = useState<SettingsTab | null>(
    null,
  );
  const [copied, setCopied] = useState(false);
  const [viewResetKey, setViewResetKey] = useState(0);
  // Only a board that cannot be drawn says no: the home page then takes its final
  // layout before the board arrives, with the pictures under it on their way.
  const [previewDraws3D, setPreviewDraws3D] = useState(true);
  const { graphics } = useSettings();
  const previewZoomAvailable = previewDraws3D && graphics !== "toaster";
  function resetBoardView() {
    updateSettings({ boardZoom: BOARD_ZOOM.default });
    setViewResetKey((key) => key + 1);
  }
  // Everyone has the Debug tab; the small badges stay for development and ?debug.
  const badges =
    import.meta.env.DEV ||
    new URLSearchParams(window.location.search).has("debug");
  const { serverState, viewState, reducedMotion } = useDirector();
  const [chosenDisplay, setChosenDisplay] = useState(readDisplay);
  function changeDisplay(next: Display) {
    saveDisplay(next);
    setChosenDisplay(next);
  }
  const display: Display = credentials?.screen ? "tv" : chosenDisplay;
  const room = useRoom(credentials, display);
  useClosedDoor(room, streamer);
  const leads =
    room.you?.seat != null && room.you.seat === room.lobby?.hostSeat;
  // A leader who is filmed hides the code on every screen of the room. The
  // choice of each player for their other rooms stays as it was.
  const filmed = streamer || room.lobby?.streamer === true;
  // Until the room has said so, its code waits: one image of it is enough. Whoever
  // has just opened it has nothing to wait for: nobody else is in there yet.
  const [opened, setOpened] = useState<string | null>(null);
  const codeHidden =
    filmed ||
    (credentials !== null && !room.lobby && credentials.roomCode !== opened);
  function changeStreamer(enabled: boolean) {
    keepStreamer(enabled);
    if (!enabled && leads && room.lobby?.streamer) room.lock(true, false);
  }
  const streamerChange = room.lobby?.streamer && !leads ? null : changeStreamer;
  useEffect(() => {
    if (!filmed) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("room");
    if (/^\/rooms\//.test(url.pathname)) url.pathname = "/";
    window.history.replaceState(
      null,
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
  }, [filmed]);
  const { atDoor } = room;
  const token = credentials?.token;
  const seated = room.you !== null && room.you.seat !== null;
  useEffect(() => {
    if (token && seated) noteController(token, chosenDisplay === "controller");
  }, [token, seated, chosenDisplay]);
  const tvEntry = !credentials && window.location.pathname === "/tv";
  const television = tvEntry || (credentials !== null && display === "tv");
  useTelevision(television);
  useWakeLock(television, serverState ?? room.lobby);
  useGameAudio(
    // A television plays the sounds of the whole table around it.
    display === "tv"
      ? (room.lobby?.seats ?? []).map((entry) => entry.seat)
      : deviceSeats(room.lobby, room.you?.seat ?? null),
  );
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
  const pawns = useMemo(() => seatPawns(room.lobby), [room.lobby]);
  const tablePawns = useMemo(() => seatedPawns(room.lobby), [room.lobby]);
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
  const {
    offer,
    accept: acceptOffer,
    decline: declineOffer,
  } = useSeatOffer(
    credentials === null,
    invitationCode,
    invitationCode !== null && isHandheld(),
  );
  /** This tab now plays that seat, or shows that room. */
  function sitDown(seat: RoomCredentials) {
    director.reset(null);
    setCredentials(seat);
    // A television keeps the address that brings it back as a television.
    window.history.replaceState(
      null,
      "",
      `${seat.screen ? "/tv" : "/"}${streamerRef.current || filmed ? "" : `?room=${seat.roomCode}`}`,
    );
  }
  async function resume() {
    if (entering.current) return;
    entering.current = true;
    try {
      const controller = arrival.besideTv || offer?.controller;
      const seat = await acceptOffer();
      if (!seat) return;
      keepCredentials(seat);
      setFormError(null);
      // Back in front of the television whose code was just scanned again.
      // Or back to a match it was the controller of.
      if (controller && isPhone()) changeDisplay("controller");
      sitDown(seat);
    } finally {
      entering.current = false;
    }
  }
  // Play opens an empty lobby; a code joins a friend's room instead.
  async function enter(join = false, target = invitationCode ?? joinCode) {
    if (entering.current) return;
    const cleanName = nameToSend(name);
    const code = target.trim().toUpperCase();
    if (!cleanName) {
      setFormError({
        from: "play",
        message: t(
          "Choisissez un nom pour prendre place sur le plateau.",
          "Enter a player name.",
        ),
      });
      document.getElementById("player-name")?.focus();
      return;
    }
    if (join && !RoomCodeSchema.safeParse(code).success) {
      setFormError({
        from: "join",
        message: t(
          "Le code de salle contient six lettres ou chiffres.",
          "Room codes contain six letters or digits.",
        ),
      });
      document.getElementById("room-code")?.focus();
      return;
    }
    await openSeat(join ? "join" : "play", async () => {
      // Someone who types the code of a room they already play in keeps their place.
      const own = join ? await ownSeat(code, cleanName, isHandheld()) : null;
      if (own) keepCredentials(own);
      const entered =
        own ??
        (await enterRoom(
          cleanName,
          join ? config : { ...config, randomnessMode: "secure" },
          join ? code : undefined,
        ));
      try {
        localStorage.setItem("polytour-name", cleanName);
      } catch {
        // Entering a room still works when browser storage is unavailable.
      }
      // Whoever scans the code of a television plays in front of it.
      changeDisplay(
        join && code === arrival.room && arrival.besideTv && isPhone()
          ? "controller"
          : "board",
      );
      return entered;
    });
  }
  /** A television shows a room: a new one, or the one with this code. */
  async function showOnTv(code?: string) {
    const target = code?.trim().toUpperCase();
    if (target !== undefined && !RoomCodeSchema.safeParse(target).success) {
      setFormError({
        from: "join",
        message: t(
          "Le code de salle contient six lettres ou chiffres.",
          "Room codes contain six letters or digits.",
        ),
      });
      return;
    }
    await openSeat(target ? "join" : "play", () =>
      enterAsScreen({ ...config, randomnessMode: "secure" }, target),
    );
  }
  /** The code of a seat that did not get through: it may still work. */
  const [unsentLink, setUnsentLink] = useState<string | null>(null);
  /** Adds this device to a place its player has, with the code they scanned. */
  async function linkThisDevice(code: string, key: string) {
    await openSeat("join", async () => {
      const entered = await enterByLink(code, key).catch((error: unknown) => {
        // The room refused it, or nobody could ask the room.
        const refused =
          error instanceof RoomRequestError &&
          (error.status === 409 || error.status === 404);
        setUnsentLink(refused ? null : key);
        throw error;
      });
      setUnsentLink(null);
      // The player holds this phone in front of the screen that showed it.
      changeDisplay(isPhone() ? "controller" : "board");
      return entered;
    });
  }
  async function openSeat(
    from: FormError["from"],
    open: () => Promise<RoomCredentials>,
  ) {
    if (entering.current) return;
    entering.current = true;
    setLoading(true);
    setFormError(null);
    try {
      const seat = await open();
      if (from === "play") setOpened(seat.roomCode);
      sitDown(seat);
    } catch (error) {
      setFormError({
        from,
        message:
          error instanceof Error
            ? error.message
            : t(
                "Impossible d’ouvrir la partie. Réessayez.",
                "Could not open the game. Try again.",
              ),
      });
    } finally {
      entering.current = false;
      setLoading(false);
    }
  }
  // The code works once: only the first run of this page may use it.
  const linking = useRef(false);
  useEffect(() => {
    if (!arrival.link || !arrival.room || invalidInvitation || linking.current)
      return;
    linking.current = true;
    // Gone from the address before anything else, so no reload tries it again.
    window.history.replaceState(
      null,
      "",
      streamerRef.current ? "/" : `/?room=${arrival.room}`,
    );
    void linkThisDevice(arrival.room, arrival.link);
  });
  // The address of a seat, opened in a tab that already shows its room, only
  // changes what follows the hash: the browser does not load the page again.
  useEffect(() => {
    const follow = () => {
      if (readArrival(window.location).link) window.location.reload();
    };
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, []);
  async function leave(): Promise<boolean> {
    if (!(await room.leave())) return false;
    forgetCredentials();
    changeDisplay("board");
    setCredentials(null);
    setInvitationCode(null);
    setJoinCode("");
    setFormError(null);
    setConfig((current) => {
      const usual = newRoomConfig(false).decisionSeconds;
      return {
        ...current,
        randomnessMode: "secure",
        // A television that showed the room of a computer opens its own as ever.
        ...(credentials?.screen &&
          current.decisionSeconds === usual && {
            decisionSeconds: newRoomConfig(true).decisionSeconds,
          }),
      };
    });
    director.reset(null);
    setSelected(null);
    // A television goes back to the page that opens rooms on televisions.
    window.history.replaceState(null, "", credentials?.screen ? "/tv" : "/");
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
  const { view: match, lost: matchLost } = useMatchView(
    credentials !== null,
    Boolean(isGame),
  );
  // A controller has no board. A phone that scanned a code beside a screen is
  // about to be one: it is not worth fetching the 3D for its first page.
  const light =
    display === "controller" ||
    (credentials === null &&
      (arrival.besideTv || arrival.link !== null) &&
      isPhone());
  useEffect(() => {
    if (!light) preloadMatch();
    else if (display === "controller") preloadSounds();
  }, [light, display]);
  useEffect(() => {
    if (isGame) setHomeSettingsTab(null);
  }, [isGame]);
  const roomOffline = room.leaving || room.connection !== "online";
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
    debtLimitedToAssets: room.lobby
      ? room.lobby.debtLimitedToAssets === true
      : true,
    powerCutLaps: room.lobby
      ? powerCutLaps(room.lobby)
      : CHANCE_AMOUNTS.powerCutLaps,
    shieldRule: room.lobby ? shieldRule(room.lobby) : "laps",
    unusableCardPay: room.lobby ? room.lobby.unusableCardPay === true : true,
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
  const MatchScreen =
    match && (display === "controller" ? match.ControllerView : match.default);
  const preview = !light && (
    <BoardPreview
      config={previewConfig}
      pawns={credentials ? tablePawns : undefined}
      viewResetKey={viewResetKey}
      onSelect={setSelected}
      onAvailable={setPreviewDraws3D}
    />
  );
  const resumeOffer = offer && (
    <ResumeOffer
      name={offer.name}
      status={offer.status}
      code={
        streamer || invitationCode !== null ? null : offer.credentials.roomCode
      }
      disabled={loading}
      onResume={() => void resume()}
      onDecline={declineOffer}
    />
  );
  return (
    <SeatPawns value={pawns}>
      <main
        className={isGame ? "game-shell" : "lobby-shell"}
        data-reduced-motion={reducedMotion}
      >
        {/* On a controller, the wheel is on the television. */}
        {display === "controller" ? (
          <ControllerPace />
        ) : (
          <StartOrderMoment tv={display === "tv"} />
        )}
        {!isGame && (
          <AppHeader
            tv={
              room.you && credentials && !credentials.screen ? (
                <DevicesButton
                  className="text-button"
                  room={room}
                  code={credentials.roomCode}
                  streamer={codeHidden}
                  display={display}
                  onDisplay={changeDisplay}
                />
              ) : (
                !credentials &&
                invitationCode === null &&
                !tvEntry && <TvLink />
              )
            }
            streamer={codeHidden}
            onStreamerChange={credentials ? undefined : changeStreamer}
            settingsOpen={homeSettingsTab !== null}
            onSettings={() => setHomeSettingsTab("game")}
            onHelp={() => setHelpOpen(true)}
            onLeave={
              credentials || invitationCode !== null || tvEntry
                ? () => void leave()
                : undefined
            }
            leaving={room.leaving}
            leaveDisabled={loading || room.leaving}
          />
        )}
        {!credentials ? (
          tvEntry ? (
            <TvEntry
              code={joinCode}
              onCode={setJoinCode}
              onNew={() => void showOnTv()}
              onShow={() => void showOnTv(joinCode)}
              loading={loading}
              newError={formError?.from === "play" ? formError.message : null}
              showError={formError?.from === "join" ? formError.message : null}
              streamer={codeHidden}
            >
              {preview}
            </TvEntry>
          ) : invitationCode !== null ? (
            <section className="welcome-grid invitation-entry">
              <InvitationEntry
                name={name}
                onName={setName}
                onJoin={() => void enter(true)}
                loading={loading}
                error={formError?.message ?? null}
                invalid={invalidInvitation}
                resume={resumeOffer}
                besideTv={arrival.besideTv}
                onRetry={
                  unsentLink && invitationCode
                    ? () => void linkThisDevice(invitationCode, unsentLink)
                    : null
                }
              />
              <div className="welcome-world">
                <div className="welcome-board-preview">{preview}</div>
              </div>
            </section>
          ) : (
            <Home
              name={name}
              onName={setName}
              code={joinCode}
              onCode={setJoinCode}
              config={config}
              onConfig={setConfig}
              onPlay={() => void enter()}
              onJoin={() => void enter(true)}
              loading={loading}
              playError={formError?.from === "play" ? formError.message : null}
              joinError={formError?.from === "join" ? formError.message : null}
              streamer={codeHidden}
              resume={resumeOffer}
              picker={previewZoomAvailable && <BoardCenterPicker />}
            >
              {preview}
            </Home>
          )
        ) : atDoor ? (
          !room.dismissed && (
            <TvDoor lobby={room.lobby} onLeave={() => void leave()} />
          )
        ) : !game && display === "tv" ? (
          <TvLobby
            room={room}
            config={config}
            code={credentials.roomCode}
            streamer={codeHidden}
          >
            {preview}
          </TvLobby>
        ) : !game ? (
          <Lobby
            room={room}
            config={config}
            code={credentials.roomCode}
            streamer={codeHidden}
            copied={copied}
            onCopy={() => void copyRoom()}
            settingsDirty={settingsDirty}
            rulesOpen={homeSettingsTab === "rules"}
            onRules={() => setHomeSettingsTab("rules")}
            display={display}
          >
            {preview}
          </Lobby>
        ) : !MatchScreen ? (
          matchLost ? (
            <SceneLost />
          ) : (
            <SceneLoading />
          )
        ) : (
          <MatchScreen
            game={game}
            credentials={credentials}
            room={room}
            config={config}
            selected={selected ?? activePosition ?? null}
            onSelect={setSelected}
            viewResetKey={viewResetKey}
            onViewReset={resetBoardView}
            streamer={codeHidden}
            onStreamerChange={streamerChange}
            copied={copied}
            copyRoom={copyRoom}
            onLeave={() => void leave()}
            onHelp={() => setHelpOpen(true)}
            badges={badges}
            cloudflarePing={cloudflarePing}
            onDebugActiveChange={changeDebugOpen}
            display={display}
            onDisplay={changeDisplay}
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
        {room.error &&
        display === "tv" &&
        (room.dismissed || room.connection === "offline") ? (
          <TvProblem
            room={room}
            screen={credentials?.screen !== undefined}
            refused={atDoor}
            message={room.error}
            error={formError?.message ?? null}
            busy={loading || room.leaving}
            onShow={() => void showOnTv(credentials?.roomCode)}
            onLeave={() => void leave()}
          />
        ) : room.error ? (
          <NetworkError
            message={room.error}
            offline={room.connection !== "online"}
            leaving={room.leaving}
            dismissed={room.dismissed}
            onHome={() => void leave()}
            onReconnect={room.reconnect}
            onDismiss={room.clearError}
          />
        ) : null}
        {room.replacedBy !== null && (
          <SeatGiven
            newcomer={room.replacedBy}
            busy={loading || room.leaving}
            error={formError?.message ?? null}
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
            streamer={codeHidden}
            onStreamerChange={streamerChange}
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
          <AppFooter
            ping={badges ? cloudflarePing : null}
            onNetwork={() => setHomeSettingsTab("debug")}
          />
        )}
      </main>
    </SeatPawns>
  );
}
export default App;
