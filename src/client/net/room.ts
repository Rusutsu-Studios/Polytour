import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { PawnId } from "../../shared/board/index.js";
import type { Action, BotDifficulty, Seat } from "../../shared/engine/index.js";
import type {
  ClientMessage,
  LobbyOp,
  LobbyState,
  RandomnessStatus,
  RoomConfig,
  RoomCredentials,
  ServerMessage,
} from "../../shared/protocol/index.js";
import {
  NOT_ADMITTED_CODE,
  OPENED_ELSEWHERE_CODE,
  PROTOCOL_VERSION,
  REMOVED_REASON,
  SEAT_GIVEN_CODE,
  UNLINKED_REASON,
} from "../../shared/protocol/index.js";
import { DEBUG_PING_RESPONSE } from "../../shared/protocol/room-diagnostics.js";
import { director } from "../director/director.js";
import { type Display, isHandheld } from "../display.js";
import { translate } from "../i18n.js";
import { watchReturns } from "./coming-back.js";
import { sellerKeepsLooking } from "./considering.js";
import { inStep } from "./in-step.js";
import { RoomDebugController } from "./room-debug.js";
import {
  parseRoomResponse,
  RoomCredentialsSchema,
  roomIsGone,
} from "./room-response.js";
import { forgetPass, rememberPass, savedPass } from "./saved-passes.js";
import {
  forgetSeat,
  holdSeat,
  rememberSeat,
  renewSeat,
} from "./saved-seats.js";
import { serverClock } from "./server-clock.js";
import { parseServerMessage } from "./server-message.js";
import { answeredElsewhere } from "./shared-answers.js";
import { useInStep } from "./use-in-step.js";

const STORAGE_KEY = "polytour-room-v1";
/** How long controls stay still after the room asked to slow down. */
const SLOW_DOWN_MS = 2_000;
/** How many times a lost connection is tried again before the player decides. */
const RECONNECT_ATTEMPTS = 5;
const roomExpired = () =>
  translate(
    "Cette salle a expiré. Revenez à l’accueil pour créer une partie.",
    "This room has expired. Return to the home screen to create a game.",
  );
export type Connection = "connecting" | "online" | "reconnecting" | "offline";

/** The seat this tab plays. Another tab has its own, even in the same room. */
export function readCredentials(): RoomCredentials | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const value = RoomCredentialsSchema.safeParse(JSON.parse(raw) as unknown);
    return value.success ? value.data : null;
  } catch {
    return null;
  }
}
export function keepCredentials(credentials: RoomCredentials) {
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(credentials));
}
export function forgetCredentials() {
  sessionStorage.removeItem(STORAGE_KEY);
}
export const enterRoom = (
  name: string,
  config?: RoomConfig,
  code?: string,
): Promise<RoomCredentials> =>
  openRoom(
    code ? `/api/rooms/${code}/join` : "/api/rooms",
    code ? { name } : { name, config },
  );
/** Shows a room without taking a place: an existing one, or a new one. */
export async function enterAsScreen(
  config: RoomConfig,
  code?: string,
): Promise<RoomCredentials> {
  // Back from a power cut, this television is still one the room knows.
  const token = code && savedPass("screen", code);
  const entered = code
    ? await openRoom(`/api/rooms/${code}/screen`, token ? { token } : {})
    : await openRoom("/api/rooms", { screen: true, config });
  // At once: the room knows it from now on, even if the power goes before the
  // welcome.
  rememberPass("screen", entered);
  return entered;
}
/** Adds this device to the place of the player who showed this code. */
export const enterByLink = (
  code: string,
  key: string,
): Promise<RoomCredentials> => {
  // On a computer, another tab may wait for somebody else.
  const waiting = isHandheld() ? savedPass("waiting", code) : undefined;
  return openRoom(`/api/rooms/${code}/link`, {
    key,
    ...(waiting && { waiting }),
  });
};
async function openRoom(path: string, body: unknown): Promise<RoomCredentials> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error(
      translate(
        "Impossible de joindre le serveur de jeu. Vérifiez votre connexion puis réessayez.",
        "Unable to reach the game server. Check your connection and try again.",
      ),
    );
  }
  const entered = await parseRoomResponse(response);
  keepCredentials(entered);
  return entered;
}

/** Who this browser is in the room, as the server last welcomed it. */
export type RoomIdentity = Extract<ServerMessage, { type: "welcome" }>["you"];
/** A code to show a player, who adds a device to that seat with it. */
export type SeatLink = { seat: Seat; key: string; expiresAt: number };

/** `display`: what this device shows, of which the others hear what they need. */
export function useRoom(credentials: RoomCredentials | null, display: Display) {
  const tv = display === "tv";
  const [lobby, setLobby] = useState<LobbyState | null>(null);
  const [you, setYou] = useState<RoomIdentity | null>(null);
  const [connection, setConnection] = useState<Connection>("offline");
  const [error, setError] = useState<string | null>(null);
  const [randomness, setRandomness] = useState<RandomnessStatus | null>(null);
  /** Who plays in this browser's place, given away while nobody was here. */
  const [replacedBy, setReplacedBy] = useState<string | null>(null);
  /** This browser is out of the room for good: only the home screen is left. */
  const [dismissed, setDismissed] = useState(false);
  /** Why this page cannot reconnect: a television offers what can help. */
  const [halted, setHalted] = useState<"expired" | "outdated" | null>(null);
  /** What the deciding player looks at on another device, until they act. */
  const [considering, setConsidering] = useState<{
    seat: Seat;
    tile: number | null;
  } | null>(null);
  // What awaits the room's answer: a lobby operation's type, or "intent".
  // Screens show waiting only for their own command, not for every quick one.
  const [pendingOp, setPendingOp] = useState<string | null>(null);
  const pending = pendingOp !== null;
  /** The last code this device asked for, until it is used or replaced. */
  const [link, setLink] = useState<SeatLink | null>(null);
  /** The room passes on what a television has shown: older ones do not. */
  const [keepsStep, setKeepsStep] = useState(false);
  /** How often another device of this player answered before this one. */
  const [outrun, setOutrun] = useState(0);
  const present = useRef({ lobby, you });
  present.current = { lobby, you };
  /** What the room last heard about this display, and on which connection. */
  const toldDisplay = useRef<{ socket: WebSocket; tv: boolean } | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [retry, setRetry] = useState(0);
  const leavingRequest = useRef(false);
  const disconnect = useRef<(() => void) | null>(null);
  const socket = useRef<WebSocket | null>(null);
  const sequence = useRef(0);
  const pendingId = useRef<string | null>(null);
  const requestSync = useRef<(() => void) | null>(null);
  const requestTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const [debugController] = useState(() => new RoomDebugController());
  const [debugActive, setDebugGate] = useState(false);
  const roomDebug = useSyncExternalStore(
    debugController.subscribe,
    debugController.getSnapshot,
  );
  const setDebugActive = useCallback(
    (active: boolean) => {
      if (active)
        debugController.setEnvironment(!document.hidden, navigator.onLine);
      debugController.setActive(active);
      setDebugGate(active);
    },
    [debugController],
  );

  useEffect(() => {
    if (!debugActive) return;
    const updateEnvironment = () =>
      debugController.setEnvironment(!document.hidden, navigator.onLine);
    updateEnvironment();
    document.addEventListener("visibilitychange", updateEnvironment);
    window.addEventListener("online", updateEnvironment);
    window.addEventListener("offline", updateEnvironment);
    return () => {
      document.removeEventListener("visibilitychange", updateEnvironment);
      window.removeEventListener("online", updateEnvironment);
      window.removeEventListener("offline", updateEnvironment);
      debugController.setEnvironment(false, navigator.onLine);
    };
  }, [debugActive, debugController]);

  useEffect(() => {
    if (!credentials) return;
    const { token } = credentials;
    const release = holdSeat(token);
    const closing = () => renewSeat(token);
    window.addEventListener("pagehide", closing);
    return () => {
      window.removeEventListener("pagehide", closing);
      release();
    };
  }, [credentials]);

  useEffect(() => {
    function updateConnection(value: Connection) {
      setConnection(value);
      debugController.setConnection(value);
    }
    setReplacedBy(null);
    setDismissed(false);
    setHalted(null);
    setLink(null);
    if (!credentials) {
      setLobby(null);
      setYou(null);
      debugController.setSocket(null);
      updateConnection("offline");
      setError(null);
      setRandomness(null);
      setPendingOp(null);
      pendingId.current = null;
      return;
    }
    const { token } = credentials;
    let disposed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    let incompatible = false;
    /** This device is out for good, or another window took over: stay away. */
    let stopped = false;
    /** Starts over at once, whatever the last connection still pretends. */
    function connectAfresh() {
      if (reconnectTimer) clearTimeout(reconnectTimer);
      const ws = socket.current;
      if (ws) debugController.disconnect(ws);
      socket.current = null;
      requestSync.current = null;
      if (requestTimer.current) clearTimeout(requestTimer.current);
      pendingId.current = null;
      setPendingOp(null);
      ws?.close();
      attempt = 0;
      setError(null);
      connect();
    }
    const returns = watchReturns({
      socket: () =>
        disposed || stopped || incompatible || leavingRequest.current
          ? undefined
          : socket.current,
      ask: (ws) =>
        ws.send(
          JSON.stringify({
            type: "ping",
            t: Date.now(),
          } satisfies ClientMessage),
        ),
      reconnect: connectAfresh,
    });
    /**
     * A refused connection looks like a network failure to the browser, so the
     * server is asked whether the room still exists.
     */
    async function stopIfGone(roomCode: string) {
      if (!(await roomIsGone(roomCode)) || disposed || leavingRequest.current)
        return;
      stopped = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      const ws = socket.current;
      if (ws) debugController.disconnect(ws);
      socket.current = null;
      ws?.close();
      updateConnection("offline");
      forgetSeat(token);
      // This tab only forgets the place when the player goes back home.
      setDismissed(true);
      setHalted("expired");
      setError(roomExpired());
    }
    function connect() {
      if (disposed || !credentials) return;
      updateConnection(attempt || retry > 0 ? "reconnecting" : "connecting");
      const scheme = window.location.protocol === "https:" ? "wss" : "ws";
      const ws = new WebSocket(
        `${scheme}://${window.location.host}/ws/room/${credentials.roomCode}`,
        ["polytour", `seat.${credentials.token}`],
      );
      socket.current = ws;
      debugController.setSocket(ws);
      let opened = false;
      let welcomed = false;
      let syncing = false;
      let welcomeTimer: ReturnType<typeof setTimeout> | undefined;
      function sync() {
        if (syncing || ws.readyState !== WebSocket.OPEN) return;
        syncing = true;
        if (welcomed) updateConnection("reconnecting");
        ws.send(
          JSON.stringify({
            type: "sync",
            lastSeq: null,
          } satisfies ClientMessage),
        );
        if (welcomeTimer) clearTimeout(welcomeTimer);
        welcomeTimer = setTimeout(() => {
          if (!disposed && syncing && socket.current === ws)
            ws.close(1000, "Room synchronization timed out");
        }, 10_000);
      }
      requestSync.current = sync;
      ws.addEventListener("open", () => {
        opened = true;
        if (disposed || socket.current !== ws) return;
        // The upgrade alone does not mean the Durable Object loaded this room.
        // Keep actions blocked and the retry budget intact until its welcome.
        sync();
      });
      ws.addEventListener("message", (event: MessageEvent<unknown>) => {
        if (disposed || socket.current !== ws || typeof event.data !== "string")
          return;
        returns.heard();
        if (event.data === DEBUG_PING_RESPONSE) {
          debugController.receivePong(ws);
          return;
        }
        let message: ServerMessage;
        try {
          message = parseServerMessage(event.data);
        } catch {
          incompatible = true;
          setHalted("outdated");
          setError(
            translate(
              "La salle a envoyé une réponse incompatible. Actualisez la page pour reprendre votre place.",
              "The room sent an incompatible response. Refresh the page to return to your seat.",
            ),
          );
          ws.close(1002, "Invalid room response");
          return;
        }
        if (!welcomed && message.type !== "welcome") return;
        serverClock.heard(ws);
        switch (message.type) {
          case "welcome": {
            if (message.protocolVersion !== PROTOCOL_VERSION) {
              incompatible = true;
              setHalted("outdated");
              setError(
                translate(
                  "Le jeu a été mis à jour. Actualisez la page pour retrouver votre salle.",
                  "The game has been updated. Refresh the page to return to your room.",
                ),
              );
              ws.close();
              return;
            }
            welcomed = true;
            syncing = false;
            attempt = 0;
            if (welcomeTimer) clearTimeout(welcomeTimer);
            debugController.welcome(ws, message.roomDebugVersion);
            serverClock.setSocket(ws);
            updateConnection("online");
            setError(null);
            sequence.current = message.seq;
            setLobby(message.lobby);
            setConsidering(null);
            // A waiting member can be welcomed again into a seat, and the
            // leader's return to the lobby welcomes everyone without a game.
            setYou(message.you);
            const { seat, member, screen } = message.you;
            if (screen) rememberPass("screen", credentials);
            else if (member) rememberPass("waiting", credentials);
            else forgetPass(token);
            if (seat === null) forgetSeat(token);
            else
              rememberSeat(
                { ...credentials, seat: message.you.seat },
                message.lobby.seats.find(
                  ({ seat }) => seat === message.you.seat,
                )?.name ?? "",
              );
            setRandomness(
              message.snapshot?.status === "finished"
                ? null
                : message.randomness,
            );
            inStep.reset(message.seq);
            setKeepsStep(message.stepVersion !== undefined);
            director.reset(message.snapshot, message.seq);
            setPendingOp(null);
            pendingId.current = null;
            if (requestTimer.current) clearTimeout(requestTimer.current);
            break;
          }
          case "room-diagnostics":
            debugController.receiveDiagnostics(ws, message.value);
            break;
          case "events":
            if (syncing) break;
            if (message.toSeq <= sequence.current) break;
            if (message.fromSeq !== sequence.current + 1) {
              sync();
              break;
            }
            sequence.current = message.toSeq;
            // Something happened, so what they were looking at is settled.
            if (
              !sellerKeepsLooking(
                message.events,
                director.getSnapshot().serverState,
              )
            )
              setConsidering(null);
            director.receive(message.events);
            if (message.proofs?.length)
              setRandomness({
                status: "resolved",
                proof: message.proofs[message.proofs.length - 1].proof,
              });
            if (message.events.some((event) => event.type === "GameOver"))
              setRandomness(null);
            break;
          case "lobby":
            setLobby(message.lobby);
            break;
          case "randomness":
            setRandomness(message);
            break;
          case "link":
            setLink({
              seat: message.seat,
              key: message.key,
              expiresAt: message.expiresAt,
            });
            break;
          case "ack":
          case "reject":
            if (message.id === pendingId.current) {
              if (requestTimer.current) clearTimeout(requestTimer.current);
              const settle = () => {
                pendingId.current = null;
                setPendingOp(null);
              };
              if (
                message.type === "reject" &&
                message.reason === "rate-limited"
              )
                requestTimer.current = setTimeout(settle, SLOW_DOWN_MS);
              else settle();
            }
            if (
              message.type === "reject" &&
              answeredElsewhere(
                message.reason,
                present.current.lobby,
                present.current.you?.seat ?? null,
              )
            )
              setOutrun((count) => count + 1);
            else if (message.type === "reject") {
              const reasons: Record<string, readonly [string, string]> = {
                "game-paused": [
                  "La partie est en pause. Reprenez-la depuis le menu pause.",
                  "The game is paused. Resume it from the pause menu.",
                ],
                "pause-cooldown": [
                  "La salle peut demander une pause toutes les 5 minutes. Le menu indique le temps restant.",
                  "The room can request a pause every 5 minutes. The menu shows the time remaining.",
                ],
                "decision-expired": [
                  "Le temps de décision est écoulé. Le jeu applique le choix automatique.",
                  "The decision time has expired. The game applies the automatic choice.",
                ],
                "stale-state": [
                  "La partie a avancé. Vos choix ont été actualisés, réessayez.",
                  "The game has moved on. Your choices have been updated; try again.",
                ],
                stale: [
                  "La partie a avancé. Vos choix ont été actualisés, réessayez.",
                  "The game has moved on. Your choices have been updated; try again.",
                ],
                "randomness-pending": [
                  "Le lancer attend son signal aléatoire. Patientez un instant.",
                  "The roll is waiting for its random result. Wait a moment.",
                ],
                "rate-limited": [
                  "Trop de changements à la suite. Patientez quelques secondes puis réessayez.",
                  "Too many changes in a row. Wait a few seconds, then try again.",
                ],
                "not-removable": [
                  "Cette personne n’a plus cette place.",
                  "That person no longer has this seat.",
                ],
                "not-host": [
                  "Seul l’hôte peut démarrer ou régler la partie.",
                  "Only the host can start the game or change its settings.",
                ],
                "host-only": [
                  "Seul le chef de salle peut faire cela.",
                  "Only the room leader can do that.",
                ],
                "not-seated": [
                  "Vous attendez encore une place dans cette salle.",
                  "You are still waiting for a seat in this room.",
                ],
                "not-your-seat": [
                  "Ce joueur n’est pas sur votre écran.",
                  "That player is not on your screen.",
                ],
                "not-local": [
                  "Ce joueur ne partage plus un écran de la salle.",
                  "That player no longer shares a screen in this room.",
                ],
                "not-transferable": [
                  "Le rôle de chef ne peut aller qu’à une autre personne connectée avec son propre appareil.",
                  "The leader role can only go to another connected person on their own device.",
                ],
                "screen-not-found": [
                  "Cet écran n’est plus relié à la salle.",
                  "That screen is no longer connected to the room.",
                ],
                "member-not-found": [
                  "Cette personne n’attend plus dans la salle.",
                  "That person is no longer waiting in this room.",
                ],
                "already-seated": [
                  "Vous avez déjà une place dans cette partie.",
                  "You already have a seat in this game.",
                ],
                "not-admitted": [
                  "Le chef de salle doit d’abord vous laisser entrer.",
                  "The room leader has to let you in first.",
                ],
                "pause-in-progress": [
                  "Une pause est en cours de vote. Réessayez après le vote.",
                  "A pause vote is under way. Try again after the vote.",
                ],
                "game-not-started": [
                  "La partie n’a pas encore commencé. Attendez le départ.",
                  "The game has not started yet. Wait for the host to start it.",
                ],
                "game-already-started": [
                  "La partie a déjà commencé. Les réglages sont fixés.",
                  "The game has already started. Its settings are locked.",
                ],
                "players-required": [
                  "Il faut au moins deux joueurs. Invitez un ami ou ajoutez un bot.",
                  "At least two players are needed. Invite a friend or add a bot.",
                ],
                "seat-taken": [
                  "Cette place vient d’être prise. La salle est à jour.",
                  "That seat was just taken. The room is up to date.",
                ],
                "pawn-taken": [
                  "Ce pion est déjà pris. Choisissez-en un autre.",
                  "That pawn is already taken. Choose another one.",
                ],
                "unknown-seat": [
                  "Cette salle n’a pas autant de places.",
                  "This room does not have that many seats.",
                ],
                "not-a-bot": [
                  "Cette place n’est plus occupée par un bot.",
                  "That seat is no longer held by a bot.",
                ],
                "player-present": [
                  "Cette personne joue toujours : elle garde sa place.",
                  "That person is still playing and keeps their seat.",
                ],
                "game-over": [
                  "La partie est terminée. Revenez à l’accueil pour en créer une autre.",
                  "The game has ended. Return to the home screen to create another.",
                ],
                "not-your-turn": [
                  "Ce choix appartient à un autre joueur. Attendez votre tour.",
                  "This decision belongs to another player. Wait for your turn.",
                ],
                "not-active-seat": [
                  "Ce choix appartient à un autre joueur. Attendez votre tour.",
                  "This decision belongs to another player. Wait for your turn.",
                ],
                "incompatible-saved-match": [
                  "Cette partie sauvegardée utilise une version incompatible. Revenez à l’accueil pour créer une partie.",
                  "This saved game uses an incompatible version. Return to the home screen to create a game.",
                ],
                "illegal-action": [
                  "Ce choix n’est plus disponible. Vérifiez les actions proposées.",
                  "This choice is no longer available. Check the available actions.",
                ],
              };
              const knownReason = reasons[message.reason];
              setError(
                knownReason
                  ? translate(...knownReason)
                  : (message.message ??
                      translate(
                        "Ce choix n’est plus disponible. Réessayez.",
                        "This choice is no longer available. Try again.",
                      )),
              );
            }
            break;
          case "presence":
            // A screen that leaves or comes back has nothing chosen yet.
            setConsidering((current) =>
              current?.seat === message.seat ? null : current,
            );
            setLobby((current) =>
              current
                ? {
                    ...current,
                    seats: current.seats.map((seat) =>
                      seat.seat === message.seat
                        ? {
                            ...seat,
                            online: message.status === "online",
                            control:
                              message.status === "bot" ? "bot" : seat.control,
                          }
                        : seat,
                    ),
                  }
                : current,
            );
            break;
          case "considering":
            setConsidering({ seat: message.seat, tile: message.tile });
            break;
          case "shown":
          case "skip":
          case "music":
            inStep.hear(message);
            break;
          case "pong":
            serverClock.receive(ws, message);
            break;
        }
      });
      ws.addEventListener("close", (event) => {
        if (welcomeTimer) clearTimeout(welcomeTimer);
        if (disposed || socket.current !== ws) return;
        debugController.disconnect(ws);
        requestSync.current = null;
        if (requestTimer.current) clearTimeout(requestTimer.current);
        setPendingOp(null);
        pendingId.current = null;
        if (incompatible) {
          updateConnection("offline");
          return;
        }
        // This place is gone for good: trying again would change nothing.
        if (event.code === SEAT_GIVEN_CODE) {
          stopped = true;
          forgetSeat(credentials.token);
          updateConnection("offline");
          forgetSeat(token);
          setError(null);
          setReplacedBy(event.reason);
          return;
        }
        // Trying again here would only close that other window in turn.
        if (event.code === OPENED_ELSEWHERE_CODE) {
          stopped = true;
          updateConnection("offline");
          setError(
            translate(
              "La partie continue dans une autre fenêtre. Reconnectez-vous pour la reprendre ici.",
              "The game goes on in another window. Reconnect to continue here.",
            ),
          );
          return;
        }
        if (
          event.code === 1008 ||
          event.code === NOT_ADMITTED_CODE ||
          event.reason === "Room expired"
        ) {
          stopped = true;
          updateConnection("offline");
          const left = event.reason === "Left room";
          // Other 1008 refusals are about one connection: the place is kept.
          const lost = event.code !== 1008 || left;
          // The tab that quits learns whether its place is still kept.
          // One told later, as it comes back, has lost it for sure.
          if (lost && (!left || event.code === NOT_ADMITTED_CODE))
            forgetSeat(token);
          if (lost) forgetPass(token);
          // The leave response may arrive after the server closes our socket.
          if (left && leavingRequest.current) return;
          if (lost) {
            // A reload must not try this dead capability again.
            forgetCredentials();
            setDismissed(true);
          }
          if (event.reason === "Room expired") setHalted("expired");
          setError(
            left
              ? translate(
                  "Vous avez quitté cette salle depuis un autre onglet ou un autre appareil. Revenez à l’accueil pour rejoindre une salle.",
                  "You left this room from another tab or device. Return to the home screen to join a room.",
                )
              : event.reason === "Room expired"
                ? roomExpired()
                : event.reason === UNLINKED_REASON
                  ? translate(
                      "Cet appareil a été déconnecté de votre place depuis un autre. Scannez un nouveau code QR pour le relier.",
                      "This device was disconnected from your seat by another one. Scan a new QR code to link it again.",
                    )
                  : credentials.screen && event.code === NOT_ADMITTED_CODE
                    ? translate(
                        "Cette salle ne s’affiche plus sur cet écran. Entrez son code pour l’afficher à nouveau.",
                        "This room no longer shows on this screen. Enter its code to show it again.",
                      )
                    : event.reason === REMOVED_REASON
                      ? translate(
                          "Le chef de salle vous a retiré de la salle. Revenez à l’accueil pour créer ou rejoindre une autre partie.",
                          "The room leader removed you from the room. Return to the home screen to create or join another game.",
                        )
                      : event.code === NOT_ADMITTED_CODE
                        ? translate(
                            "Le chef de salle n’a pas accepté votre entrée. Revenez à l’accueil pour rejoindre une autre partie.",
                            "The room leader did not let you in. Return to the home screen to join another game.",
                          )
                        : translate(
                            "La connexion à cette salle a été refusée. Actualisez la page ou revenez à l’accueil.",
                            "The room refused the connection. Refresh the page or return to the home screen.",
                          ),
          );
          return;
        }
        attempt += 1;
        const last = attempt > RECONNECT_ATTEMPTS;
        updateConnection(last ? "offline" : "reconnecting");
        // Asked at once, then again in case the network was down until now.
        if (!opened && (attempt === 1 || last))
          void stopIfGone(credentials.roomCode);
        if (!last)
          reconnectTimer = setTimeout(
            connect,
            Math.min(500 * 2 ** attempt, 8000),
          );
        else
          setError(
            translate(
              "La salle ne répond pas. Reconnectez-vous ou revenez à l’accueil.",
              "The room is not responding. Reconnect or return to the home screen.",
            ),
          );
      });
      ws.addEventListener("error", () => {
        if (!disposed && socket.current === ws)
          updateConnection("reconnecting");
      });
    }
    connect();
    function dispose() {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (requestTimer.current) clearTimeout(requestTimer.current);
      returns.stop();
      const ws = socket.current;
      if (ws) debugController.disconnect(ws);
      socket.current = null;
      requestSync.current = null;
      ws?.close();
    }
    disconnect.current = dispose;
    return () => {
      dispose();
      if (disconnect.current === dispose) disconnect.current = null;
    };
  }, [credentials, retry, debugController]);

  // A new connection starts as an ordinary device: say again what this one is.
  const seated = you !== null && you.seat !== null;
  useEffect(() => {
    const ws = socket.current;
    if (connection !== "online" || !seated || ws?.readyState !== WebSocket.OPEN)
      return;
    const told =
      toldDisplay.current?.socket === ws ? toldDisplay.current.tv : false;
    if (told === tv) return;
    toldDisplay.current = { socket: ws, tv };
    ws.send(JSON.stringify({ type: "display", tv } satisfies ClientMessage));
  }, [connection, seated, tv]);

  // A television at the door of a locked room shows nothing of it yet.
  const atDoor =
    you?.screen !== undefined &&
    lobby?.screens?.find((entry) => entry.id === you.screen)?.asks === true;
  // The board of a visitor who waits for a place is no television to the room,
  // until that place is theirs.
  const visiting = tv && !seated && you?.screen === undefined;
  // After the display, which the room has to know first.
  useInStep({
    socket,
    online: connection === "online" && keepsStep,
    display: you === null || atDoor || visiting ? null : display,
    lobby,
  });

  async function leave(): Promise<boolean> {
    if (leavingRequest.current) return false;
    if (!credentials) return true;
    leavingRequest.current = true;
    setLeaving(true);
    setError(null);
    const controller = new AbortController();
    const departureTimer = setTimeout(() => controller.abort(), 10_000);
    try {
      let seatKept = false;
      const response = await fetch(`/api/rooms/${credentials.roomCode}/leave`, {
        method: "POST",
        headers: { Authorization: `Bearer ${credentials.token}` },
        signal: controller.signal,
      });
      // An expired room or revoked capability already releases this local seat.
      if (response.status !== 401 && response.status !== 404) {
        if (response.status !== 200) throw new Error("Room departure failed");
        const body: unknown = await response.json();
        if (
          !body ||
          typeof body !== "object" ||
          !("ok" in body) ||
          body.ok !== true
        )
          throw new Error("Invalid room departure response");
        seatKept = "seatKept" in body && body.seatKept === true;
      }
      // The home screen offers a running match to a player who changes their mind.
      if (seatKept) renewSeat(credentials.token);
      else forgetSeat(credentials.token);
      forgetPass(credentials.token);
      disconnect.current?.();
      setConnection("offline");
      debugController.setConnection("offline");
      setPendingOp(null);
      pendingId.current = null;
      setError(null);
      return true;
    } catch {
      setError(
        translate(
          "Votre départ n’a pas été confirmé. Vérifiez votre connexion puis réessayez.",
          "Your departure was not confirmed. Check your connection and try again.",
        ),
      );
      return false;
    } finally {
      clearTimeout(departureTimer);
      leavingRequest.current = false;
      setLeaving(false);
    }
  }

  function send(message: ClientMessage) {
    if (leavingRequest.current) return;
    if (
      connection !== "online" ||
      socket.current?.readyState !== WebSocket.OPEN
    ) {
      setError(
        translate(
          "Connexion en cours. Attendez le retour de la salle.",
          "Connecting. Wait for the room to reconnect.",
        ),
      );
      return;
    }
    // React may not have rendered the disabled button yet after the first click.
    // Never send a second command while its predecessor is awaiting confirmation.
    if ("id" in message && pendingId.current) return;
    setError(null);
    if ("id" in message) {
      pendingId.current = message.id;
      setPendingOp(message.type === "lobby" ? message.op.type : message.type);
      if (requestTimer.current) clearTimeout(requestTimer.current);
      requestTimer.current = setTimeout(() => {
        pendingId.current = null;
        setPendingOp(null);
        setError(
          translate(
            "Votre choix n’a pas été confirmé. La salle est actualisée ; vérifiez le plateau avant de rejouer.",
            "Your choice was not confirmed. The room is being refreshed; check the board before playing again.",
          ),
        );
        requestSync.current?.();
      }, 10_000);
    }
    socket.current.send(JSON.stringify(message));
  }
  /** Hints never wait for an answer, and are worth nothing once late. */
  function hint(
    message: Extract<ClientMessage, { type: "consider" | "here" }>,
  ) {
    if (
      connection === "online" &&
      socket.current?.readyState === WebSocket.OPEN
    )
      socket.current.send(JSON.stringify(message));
  }
  const lobbyOp = (op: LobbyOp) =>
    send({ type: "lobby", id: crypto.randomUUID(), op });
  return {
    lobby,
    you,
    connection,
    error,
    randomness,
    pending,
    pendingOp,
    leaving,
    leave,
    roomDebug,
    setDebugActive,
    clearError: () => setError(null),
    reconnect: () => {
      if (!leavingRequest.current) setRetry((value) => value + 1);
    },
    /** A local player's seat acts on this device's behalf when given. */
    act: (action: Action, seat?: Seat) =>
      send({
        type: "intent",
        id: crypto.randomUUID(),
        atSeq: sequence.current,
        action,
        ...(seat === undefined ? {} : { seat }),
      }),
    /** Lets the others see the space this player is looking at. */
    consider: (tile: number | null, seat: Seat) =>
      hint({ type: "consider", tile, seat }),
    /** Somebody is behind this screen after all. */
    here: () => hint({ type: "here" }),
    replacedBy,
    dismissed,
    halted,
    considering,
    atDoor,
    outrun,
    start: (fillBots = true) => lobbyOp({ type: "start", fillBots }),
    settings: (config: RoomConfig) => lobbyOp({ type: "settings", config }),
    addBot: (seat: Seat) => lobbyOp({ type: "add-bot", seat }),
    removeBot: (seat: Seat) => lobbyOp({ type: "remove-bot", seat }),
    botDifficulty: (seat: Seat, difficulty: BotDifficulty) =>
      lobbyOp({ type: "bot-difficulty", seat, difficulty }),
    addLocal: (seat: Seat, name: string) =>
      lobbyOp({ type: "add-local", seat, name }),
    choosePawn: (seat: Seat, pawn: PawnId) =>
      lobbyOp({ type: "choose-pawn", seat, pawn }),
    removeLocal: (seat: Seat) => lobbyOp({ type: "remove-local", seat }),
    /** Frees the place of someone with their own device and locks the room. */
    removePlayer: (seat: Seat) => lobbyOp({ type: "remove-player", seat }),
    transferHost: (seat: Seat) => lobbyOp({ type: "transfer-host", seat }),
    /** The leader also says whether their screen is filmed, for all the others. */
    lock: (locked: boolean, streamer?: boolean) =>
      lobbyOp({
        type: "lock",
        locked,
        ...(streamer === undefined ? {} : { streamer }),
      }),
    admit: (member: string) => lobbyOp({ type: "admit", member }),
    /** Turns away somebody who asks, or a television. */
    deny: (id: string) =>
      lobbyOp(
        lobby?.screens?.some((screen) => screen.id === id)
          ? { type: "remove-screen", screen: id }
          : { type: "deny", member: id },
      ),
    replaceBot: (member: string, seat: Seat) =>
      lobbyOp({ type: "replace-bot", member, seat }),
    replaceBotLocally: (seat: Seat, name: string) =>
      lobbyOp({ type: "replace-bot-local", seat, name }),
    /** Someone waiting asks for a place; null withdraws the request. */
    claimSeat: (seat: Seat | null) => lobbyOp({ type: "claim-seat", seat }),
    declineClaim: (member: string) =>
      lobbyOp({ type: "decline-claim", member }),
    returnToLobby: () => lobbyOp({ type: "return-to-lobby" }),
    link,
    /** Asks for a code that adds a device to this seat; `link` holds it. */
    linkDevice: (seat: Seat) => lobbyOp({ type: "link-device", seat }),
    /** Disconnects the devices added to this player's own seat. */
    unlinkDevices: () => lobbyOp({ type: "unlink-devices" }),
    removeScreen: (screen: string) =>
      lobbyOp({ type: "remove-screen", screen }),
  };
}
