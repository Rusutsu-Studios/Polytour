import { useEffect, useRef, useState } from "react";
import type { GameConfig } from "../shared/engine/index.js";
import { resortFestivals } from "../shared/engine/index.js";
import type { RoomConfig, RoomCredentials } from "../shared/protocol/index.js";
import { RoomCodeSchema, RoomConfigSchema } from "../shared/protocol/index.js";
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
import { RoomRequestError } from "./net/room-response.js";
import { useCloudflarePing } from "./net/use-cloudflare-ping.js";
import { updateSettings } from "./settings/store.js";
import ActionButton from "./ui/ActionButton.js";
import BoardPreview from "./ui/BoardPreview.js";
import type { EntryError } from "./ui/EntryMessage.js";
import Help from "./ui/Help.js";
import HomeView from "./ui/HomeView.js";
import Icon from "./ui/Icon.js";
import LobbyView from "./ui/LobbyView.js";
import MatchView from "./ui/MatchView.js";
import PauseMenu, { type SettingsTab } from "./ui/PauseMenu.js";
import { deviceSeats } from "./ui/RoomPeople.js";
import ShellBoard from "./ui/ShellBoard.js";
import { SiteFooter, SiteHeader } from "./ui/SiteChrome.js";
import StartOrderMoment, { type StartPhase } from "./ui/StartOrderMoment.js";
import { useSeatAccent } from "./ui/use-seat-accent.js";
import "./App.css";

const DEFAULT_CONFIG = RoomConfigSchema.parse({});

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
  const [startPhase, setStartPhase] = useState<StartPhase>(null);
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
  const [formError, setFormError] = useState<EntryError>(null);
  // Null follows the active pawn; an explicit inspection stays pinned.
  const [selected, setSelected] = useState<number | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [homeSettingsTab, setHomeSettingsTab] = useState<SettingsTab | null>(
    null,
  );
  const [copied, setCopied] = useState(false);
  const [viewResetKey, setViewResetKey] = useState(0);
  const [previewZoomAvailable, setPreviewZoomAvailable] = useState(false);
  function resetBoardView() {
    updateSettings({ boardZoom: BOARD_ZOOM.default });
    setViewResetKey((key) => key + 1);
  }
  const debug =
    import.meta.env.DEV ||
    new URLSearchParams(window.location.search).has("debug");
  const { serverState, viewState, reducedMotion } = useDirector();
  const room = useRoom(credentials);
  useGameAudio(deviceSeats(room.lobby, room.you?.seat ?? null));
  const cloudflarePing = useCloudflarePing(debug, room.connection);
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
  // Rules closed while offline, or before the last command is answered, cannot
  // be sent yet: they follow as soon as the room listens again.
  const rulesWaiting = useRef(false);
  // Play opens a lobby with three bots; a code joins a friend's room instead.
  async function enter(join = false) {
    if (entering.current) return;
    const cleanName = name.trim();
    const code = (invitationCode ?? joinCode).trim().toUpperCase();
    if (!cleanName) {
      setFormError({
        about: "name",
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
        about: "code",
        message: t(
          "Le code de salle contient six lettres ou chiffres.",
          "Room codes contain six letters or digits.",
        ),
      });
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
        join ? 0 : 3,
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
      setFormError({
        // Only an unknown code is a code to correct. A full room or a lost
        // connection is said beside the button that failed.
        about: !join
          ? "play"
          : error instanceof RoomRequestError && error.status === 404
            ? "code"
            : "join",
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
  };
  const you = room.you?.seat ?? null;
  const leader = you !== null && you === room.lobby?.hostSeat;
  // The match picks its own accent; the lobby wears the colour of your seat.
  useSeatAccent(isGame ? undefined : credentials ? you : null);
  useEffect(() => {
    if (serverConfigKey === null) rulesWaiting.current = false;
    if (
      !rulesWaiting.current ||
      roomOffline ||
      room.pending ||
      homeSettingsTab !== null
    )
      return;
    rulesWaiting.current = false;
    if (leader && settingsDirty) room.settings(config);
  });
  return (
    <main
      className={isGame ? "game-shell water" : "lobby-shell"}
      data-view={isGame ? "match" : credentials ? "lobby" : "home"}
      data-reduced-motion={reducedMotion}
    >
      <StartOrderMoment onPhase={setStartPhase} />
      {!isGame && (
        <SiteHeader
          streamer={
            credentials ? null : { enabled: streamer, onChange: changeStreamer }
          }
          settingsOpen={homeSettingsTab !== null}
          leaving={room.leaving}
          leaveDisabled={loading || room.leaving}
          onSettings={() => setHomeSettingsTab("video")}
          onHelp={() => setHelpOpen(true)}
          onLeave={
            credentials || invitationCode !== null ? () => void leave() : null
          }
        />
      )}
      {!credentials ? (
        <HomeView
          name={name}
          onName={setName}
          joinCode={joinCode}
          onJoinCode={setJoinCode}
          streamer={streamer}
          config={config}
          onConfig={setConfig}
          loading={loading}
          error={formError}
          invitation={
            invitationCode === null ? null : { invalid: invalidInvitation }
          }
          onPlay={() => void enter()}
          onJoin={() => void enter(true)}
        />
      ) : !game ? (
        <LobbyView
          room={room}
          roomCode={streamer ? null : credentials.roomCode}
          config={config}
          settingsDirty={settingsDirty}
          settingsOpen={homeSettingsTab === "rules"}
          streamer={streamer}
          copied={copied}
          onCopy={() => void copyRoom()}
          onSettings={() => setHomeSettingsTab("rules")}
        />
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
          debug={debug}
          cloudflarePing={cloudflarePing}
          startPhase={startPhase}
        />
      )}
      {!isGame && (
        <ShellBoard
          place={credentials ? "lobby" : "home"}
          still={reducedMotion}
        >
          <BoardPreview
            config={previewConfig}
            onSelect={setSelected}
            viewResetKey={viewResetKey}
            onAvailableChange={setPreviewZoomAvailable}
          />
        </ShellBoard>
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
              onClick={room.reconnect}
              disabled={room.leaving}
              disabledReason={t(
                "Vous quittez la salle. Veuillez patienter.",
                "You are leaving the room. Please wait.",
              )}
            >
              {t("Reconnecter", "Reconnect")}
            </ActionButton>
          )}
          <button
            type="button"
            className="icon-button"
            aria-label={t("Fermer le message", "Dismiss message")}
            onClick={room.clearError}
          >
            <Icon name="close" />
          </button>
        </div>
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
            rulesWaiting.current =
              leader && (roomOffline || room.pending) && settingsDirty;
            setHomeSettingsTab(null);
          }}
          onLeave={() => {}}
          onViewReset={resetBoardView}
          zoomAvailable={previewZoomAvailable}
          streamer={streamer}
          onStreamerChange={changeStreamer}
          debugAvailable={debug}
          connection={room.connection}
          ping={cloudflarePing}
          roomDebug={credentials ? room.roomDebug : null}
          ownSeat={room.you?.seat ?? null}
          onDebugActiveChange={room.setDebugActive}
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
        <SiteFooter
          debug={debug}
          ping={cloudflarePing}
          onDebug={() => setHomeSettingsTab("debug")}
        />
      )}
    </main>
  );
}
export default App;
