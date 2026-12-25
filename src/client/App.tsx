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
  keepCredentials,
  readCredentials,
  useRoom,
} from "./net/room.js";
import { ownSeat } from "./net/saved-seats.js";
import { useCloudflarePing } from "./net/use-cloudflare-ping.js";
import { useSeatOffer } from "./net/use-seat-offer.js";
import { loadMatchView, matchFilesLost, preloadMatch } from "./preload.js";
import { updateSettings, useSettings } from "./settings/store.js";
import { SeatGiven } from "./ui/AbsentPlayers.js";
import AppFooter from "./ui/AppFooter.js";
import AppHeader from "./ui/AppHeader.js";
import BoardCenterPicker from "./ui/BoardCenterPicker.js";
import BoardPreview, { SceneLoading, SceneLost } from "./ui/BoardPreview.js";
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

const DEFAULT_CONFIG = RoomConfigSchema.parse({});

/** What went wrong on the first page, and which of its two forms says so. */
type FormError = { from: "play" | "join"; message: string };

type MatchViewComponent = typeof import("./ui/MatchView.js").default;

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
): { view: MatchViewComponent | null; lost: boolean } {
  const [view, setView] = useState<MatchViewComponent | null>(null);
  const [lost, setLost] = useState(false);
  useEffect(() => {
    if (view || !seated) return;
    let current = true;
    loadMatchView().then(
      (module) => {
        if (current) setView(() => module.default);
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
  } = useSeatOffer(credentials === null, invitationCode);
  /** This tab now plays that seat. */
  function sitDown(seat: RoomCredentials) {
    director.reset(null);
    setCredentials(seat);
    window.history.replaceState(
      null,
      "",
      streamerRef.current
        ? window.location.pathname
        : `${window.location.pathname}?room=${seat.roomCode}`,
    );
  }
  async function resume() {
    if (entering.current) return;
    entering.current = true;
    try {
      const seat = await acceptOffer();
      if (!seat) return;
      keepCredentials(seat);
      setFormError(null);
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
    entering.current = true;
    setLoading(true);
    setFormError(null);
    try {
      const own = join ? await ownSeat(code, cleanName) : null;
      if (own) {
        keepCredentials(own);
        sitDown(own);
        return;
      }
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
      sitDown(entered);
    } catch (error) {
      setFormError({
        from: join ? "join" : "play",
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
  const { view: MatchView, lost: matchLost } = useMatchView(
    credentials !== null,
    Boolean(isGame),
  );
  useEffect(preloadMatch, []);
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
  const preview = (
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
        <StartOrderMoment />
        {!isGame && (
          <AppHeader
            streamer={streamer}
            onStreamerChange={credentials ? undefined : changeStreamer}
            settingsOpen={homeSettingsTab !== null}
            onSettings={() => setHomeSettingsTab("game")}
            onHelp={() => setHelpOpen(true)}
            onLeave={
              credentials || invitationCode !== null
                ? () => void leave()
                : undefined
            }
            leaving={room.leaving}
            leaveDisabled={loading || room.leaving}
          />
        )}
        {!credentials ? (
          invitationCode !== null ? (
            <section className="welcome-grid invitation-entry">
              <InvitationEntry
                name={name}
                onName={setName}
                onJoin={() => void enter(true)}
                loading={loading}
                error={formError?.message ?? null}
                invalid={invalidInvitation}
                resume={resumeOffer}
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
              streamer={streamer}
              resume={resumeOffer}
              picker={previewZoomAvailable && <BoardCenterPicker />}
            >
              {preview}
            </Home>
          )
        ) : !game ? (
          <Lobby
            room={room}
            config={config}
            code={credentials.roomCode}
            streamer={streamer}
            copied={copied}
            onCopy={() => void copyRoom()}
            settingsDirty={settingsDirty}
            rulesOpen={homeSettingsTab === "rules"}
            onRules={() => setHomeSettingsTab("rules")}
          >
            {preview}
          </Lobby>
        ) : !MatchView ? (
          matchLost ? (
            <SceneLost />
          ) : (
            <SceneLoading />
          )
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
          <NetworkError
            message={room.error}
            offline={room.connection !== "online"}
            leaving={room.leaving}
            dismissed={room.dismissed}
            onHome={() => void leave()}
            onReconnect={room.reconnect}
            onDismiss={room.clearError}
          />
        )}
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
