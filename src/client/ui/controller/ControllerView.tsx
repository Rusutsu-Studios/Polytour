import {
  type ComponentProps,
  type ReactNode,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { Action, Seat } from "../../../shared/engine/index.js";
import { isRead } from "../../../shared/protocol/read-events.js";
import { useDirector } from "../../director/director.js";
import { useLocale } from "../../i18n.js";
import { inStep } from "../../net/in-step.js";
import { useWakeLock } from "../../useWakeLock.js";
import {
  GiveSeat,
  LeaderNews,
  type SeatGift,
  StillHere,
  useSignOfLife,
} from "../AbsentPlayers.js";
import {
  isAbsent,
  replaceablePlayers,
  SeatRequests,
  TakeBotSeat,
} from "../BotTakeover.js";
import { playerStyle } from "../board-display.js";
import { newLook } from "../board-pick.js";
import CoinIcon from "../CoinIcon.js";
import DevicesButton from "../DevicesPanel.js";
import { atTheDoor } from "../door.js";
import Icon, { type IconName } from "../Icon.js";
import { LightPictures } from "../LightLot.js";
import { hasOtherDevice } from "../leave-note.js";
import MatchNews from "../MatchNews.js";
import type MatchView from "../MatchView.js";
import PauseMenu from "../PauseMenu.js";
import PlayerAvatar from "../PlayerAvatar.js";
import { MoneyCounter } from "../PlayerHud.js";
import { deviceSeats, WaitingNotice } from "../RoomPeople.js";
import { useSeatPawns } from "../seat-pawns.js";
import { useLasting } from "../useLasting.js";
import { useMoneyMoves } from "../useMoneyMoves.js";
import ControllerCities from "./ControllerCities.js";
import ControllerDecision, { useCountdown } from "./ControllerDecision.js";
import { usePace } from "./ControllerPace.js";
import ControllerPlayers from "./ControllerPlayers.js";
import ControllerResults from "./ControllerResults.js";
import ControllerRoom from "./ControllerRoom.js";
import ControllerSkip from "./ControllerSkip.js";
import ControllerStory from "./ControllerStory.js";
import ControllerWatch, { Recent } from "./ControllerWatch.js";
import { type Choice, choiceFor, type KeptChoice, lookedAt } from "./choice.js";
import { useControllerPause } from "./useControllerPause.js";
import "./Controller.css";

type Tab = "play" | "cities" | "players" | "room";

/** How long the phone says that another device was faster. */
const OUTRUN_MS = 3_200;
/**
 * What was read is gone, and an answer stands where the thumb was about to pass
 * on: it takes no tap for a moment, whether somebody skipped or time ran out.
 */
const LIFT_MS = 400;
/** A connection lost for less than this is nobody's business. */
const LOST_MS = 900;

/**
 * The match on a phone held in front of a television: no board, only what its
 * player has to answer, their own affairs, and the room. It keeps pace with the
 * television, so that nothing is known in the hand before it is seen there.
 */
export default function ControllerView({
  game,
  credentials,
  room,
  config,
  streamer,
  onStreamerChange,
  copied,
  copyRoom,
  onLeave,
  onHelp,
  onViewReset,
  cloudflarePing,
  onDebugActiveChange,
  onDisplay,
}: ComponentProps<typeof MatchView>) {
  const { t } = useLocale();
  const { serverState, busy, starterHidden, history, reducedMotion } =
    useDirector();
  const { beat, told } = usePace();
  const step = useSyncExternalStore(inStep.subscribe, inStep.getSnapshot);
  const moves = useMoneyMoves();
  const pawns = useSeatPawns();
  const [tab, setTab] = useState<Tab>("play");
  const [kept, setKept] = useState<KeptChoice | null>(null);
  const [gift, setGift] = useState<SeatGift | null>(null);
  const [offered, setOffered] = useState<string | null>(null);
  const page = useRef<HTMLDivElement>(null);

  const state = serverState ?? game;
  const { lobby } = room;
  const own = room.you?.seat ?? null;
  const member = room.you?.member ?? null;
  const mySeats = deviceSeats(lobby, own);
  const offline = room.connection !== "online";
  const waitsForRoom =
    room.pending ||
    room.leaving ||
    offline ||
    (room.randomness !== null && room.randomness.status !== "resolved");
  const pause = useControllerPause(state, room, mySeats, waitsForRoom);
  const paused = state.pause?.kind === "paused";
  const finished = game.status === "finished" && game.result !== null && !busy;
  const playing = state.status === "active";

  // The decision opens when the television has shown everything before it.
  const pending = playing && !busy ? state.pending : null;
  const asked =
    pending &&
    mySeats.includes(pending.seat) &&
    !state.players.find((player) => player.seat === pending.seat)?.bankrupt
      ? pending
      : null;
  const mine = asked !== null && !paused;
  const choice = choiceFor(kept, state, history);
  const choose = (next: Choice) => {
    if (asked) setKept({ gameId: state.gameId, pending: asked, choice: next });
  };
  const countdown = useCountdown(state);
  const act = (action: Action) => {
    if (asked) room.act(action, asked.seat === own ? undefined : asked.seat);
  };
  useLook(mine ? asked : null, choice, paused, room.consider);

  // Whose affairs the top of the phone shows: the one who plays now, if they
  // are among the players of this phone, or else its owner.
  const deciding = game.pending?.seat ?? game.activeSeat;
  const face = mySeats.includes(deciding) && !starterHidden ? deciding : own;
  const player = game.players.find((each) => each.seat === face) ?? null;
  const shared = mySeats.length > 1;
  const named = (text: string) => {
    const name = state.players.find((each) => each.seat === asked?.seat)?.name;
    return shared && name ? `${name} · ${text}` : text;
  };
  useWakeLock(playing, game);
  useBuzz(mine ? asked : null, reducedMotion);
  // One's own turn comes before whatever was being read.
  const [answered, setAnswered] = useState(asked);
  if (answered !== asked) {
    setAnswered(asked);
    if (asked) setTab("play");
  }
  const [end, setEnd] = useState(finished);
  if (end !== finished) {
    setEnd(finished);
    if (finished) setTab("play");
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: another page starts from its top.
  useEffect(() => {
    if (page.current) page.current.scrollTop = 0;
  }, [tab, asked, finished]);

  // The leader has the same people to answer as on the board.
  const leader = own !== null && own === lobby?.hostSeat;
  const waiting =
    lobby?.waiting.filter((entry) => entry.approved && entry.online) ?? [];
  const undecided = waiting.filter((entry) => entry.wants === null);
  const absent = replaceablePlayers(state, lobby).filter(
    (each) => each.control === "human",
  );
  const offerKey = `${absent.map(({ seat }) => seat)}/${undecided.map(({ id }) => id)}`;
  const offer =
    leader && absent.length && undecided.length && offered !== offerKey
      ? { waiting: undecided.map((entry) => entry.name), absent }
      : null;
  const give = (to: string | null, name: string, seat: Seat) => {
    if (isAbsent(lobby, seat))
      setGift({
        seat,
        name: lobby?.seats.find((entry) => entry.seat === seat)?.name ?? "",
        to: { name, member: to },
      });
    else if (to === null) room.replaceBotLocally(seat, name);
    else room.replaceBot(to, seat);
  };
  // The place is no longer theirs to give, or nobody's any more.
  const giving =
    gift &&
    leader &&
    playing &&
    state.players.some((each) => each.seat === gift.seat && !each.bankrupt)
      ? gift
      : null;
  const requests = leader
    ? atTheDoor(lobby).length +
      (lobby?.waiting.filter((entry) => entry.wants !== null).length ?? 0)
    : 0;
  const seatRequests = leader &&
    lobby &&
    (offer || lobby.waiting.some((entry) => entry.wants !== null)) && (
      <SeatRequests
        lobby={lobby}
        pawns={pawns}
        offer={offer}
        disabled={offline}
        pending={room.pending}
        onAccept={(id, seat) =>
          give(
            id,
            lobby.waiting.find((entry) => entry.id === id)?.name ?? "",
            seat,
          )
        }
        onDecline={room.declineClaim}
        onOffer={(current) => {
          if (current.absent.length === 1 && waiting.length)
            setGift({
              seat: current.absent[0].seat,
              name: current.absent[0].name,
              to:
                waiting.length === 1
                  ? { name: waiting[0].name, member: waiting[0].id }
                  : null,
            });
          else {
            pause.close();
            setTab("room");
          }
        }}
        onLater={() => setOffered(offerKey)}
      />
    );

  // The room wonders whether anybody holds this phone.
  const entry = lobby?.seats.find((each) => each.seat === own);
  const missed = (entry?.missed ?? 0) > 0;
  useSignOfLife(missed, room.here);
  const thoughtGone = mySeats.some((seat) => isAbsent(lobby, seat));
  const stillHere = !offline &&
    playing &&
    own !== null &&
    pause.seat !== null &&
    (thoughtGone || missed) && (
      <StillHere
        seat={own}
        absent={thoughtGone}
        tag={mine}
        onHere={room.here}
      />
    );

  const lost = useLasting(offline, LOST_MS);
  const outrun = useNews(room.outrun, OUTRUN_MS);
  // Whoever plays may pass on, not only the one it is about. A television that
  // cannot hear it yet, during an update, keeps its own time and so do they.
  const read =
    own !== null &&
    busy &&
    !paused &&
    beat !== null &&
    isRead(beat.event) &&
    beat.context.seq > step.skipped &&
    (step.kept || !lobby?.tv)
      ? beat
      : null;
  const lifting = useGone(read?.id ?? null, LIFT_MS);
  const status = finished
    ? t("Partie terminée", "Match over")
    : paused
      ? t("En pause", "Paused")
      : starterHidden
        ? t("La partie commence", "The match is starting")
        : own !== null && player?.bankrupt && !mySeats.includes(deciding)
          ? t("En faillite", "Bankrupt")
          : mySeats.includes(deciding)
            ? t("À vous !", "Your turn!")
            : t(
                `${game.players.find((each) => each.seat === deciding)?.name} joue`,
                `${game.players.find((each) => each.seat === deciding)?.name} is playing`,
              );
  // Without a television nor another device, the phone alone says very little.
  const alone = own !== null && !lobby?.tv && (entry?.devices ?? 1) < 2;
  const tabs: readonly { id: Tab; icon: IconName; label: string }[] = [
    { id: "play", icon: "dice", label: t("Jouer", "Play") },
    ...(own === null
      ? []
      : [
          {
            id: "cities" as const,
            icon: "build" as const,
            label: t("Villes", "Cities"),
          },
        ]),
    { id: "players", icon: "people", label: t("Joueurs", "Players") },
    { id: "room", icon: "sliders", label: t("Salle", "Room") },
  ];
  const cash = player && (moves.cash.get(player.seat) ?? player.cash);

  let play: ReactNode;
  if (finished && game.result)
    play = (
      <ControllerResults
        state={game}
        result={game.result}
        mySeats={mySeats}
        leader={leader}
        leaderName={
          lobby?.seats.find((each) => each.seat === lobby.hostSeat)?.name
        }
        disabled={offline}
        pending={room.pending}
        leaving={room.leaving}
        onLobby={room.returnToLobby}
        onLeave={onLeave}
      />
    );
  else if (paused) {
    // Nobody else has to agree: whoever comes back alone goes on in one tap.
    const direct =
      pause.seat !== null &&
      (state.pause?.unattended || (pause.solo && !pause.open));
    play = (
      <section className="ctl-stage ctl-paused" role="status">
        {own !== null && <PlayerAvatar seat={face ?? own} />}
        <h2>{t("Partie en pause", "Game paused")}</h2>
        {state.pause?.unattended && (
          <p>
            {t(
              "Elle vous attendait : il n’y avait plus personne.",
              "It was waiting for you: nobody was left.",
            )}
          </p>
        )}
        {direct && (
          <button
            type="button"
            className="button primary"
            disabled={waitsForRoom}
            onClick={() => {
              if (pause.seat !== null)
                room.act({ type: "ResumeGame" }, pause.seat);
              pause.close();
            }}
          >
            {t("Reprendre la partie", "Resume the game")}
          </button>
        )}
        {pause.seat !== null && (
          <button
            type="button"
            className={`button ${direct ? "secondary" : "primary"}`}
            onClick={() => pause.show()}
          >
            <Icon name="pause" size={22} />
            {t("Ouvrir le menu pause", "Open the pause menu")}
          </button>
        )}
      </section>
    );
  } else if (mine && asked)
    play = (
      <ControllerDecision
        key={`${state.gameId}:${asked.kind}:${asked.seat}:${"tile" in asked ? asked.tile : ""}`}
        state={state}
        seat={asked.seat}
        named={named}
        countdown={countdown}
        blocked={waitsForRoom}
        question={stillHere}
        act={act}
        choice={choice}
        onChoice={choose}
      />
    );
  else
    play = (
      <>
        {stillHere}
        {own === null &&
          !busy &&
          (lobby &&
          member !== null &&
          lobby.waiting.some((each) => each.id === member && each.approved) ? (
            <TakeBotSeat
              lobby={lobby}
              member={member}
              state={state}
              pawns={pawns}
              disabled={offline || room.leaving}
              pending={room.pending}
              obscured={false}
              onClaim={room.claimSeat}
            />
          ) : (
            <div className="ctl-notice">
              <WaitingNotice lobby={lobby} member={member} />
            </div>
          ))}
        <div className="ctl-stage">
          {busy && beat ? (
            <ControllerStory beat={beat} seats={mySeats} />
          ) : (
            <ControllerWatch
              state={state}
              pending={pending}
              hidden={starterHidden || busy}
              mySeats={mySeats}
              considering={room.considering}
            />
          )}
        </div>
        {player?.bankrupt && !busy && (
          <p className="ctl-notice">
            {t(
              "Votre partie s’arrête ici. Vous pouvez suivre la fin et les comptes des autres joueurs.",
              "Your game ends here. You can follow the rest of it and the other players’ cash.",
            )}
          </p>
        )}
        <Recent state={game} events={told} />
        {alone && <NoBoard onBoard={() => onDisplay("board")} />}
      </>
    );

  return (
    <LightPictures.Provider value={true}>
      <div
        className="ctl"
        data-tab={tab}
        data-turn={mine || undefined}
        data-lifting={lifting || undefined}
        style={face === null ? undefined : playerStyle(face)}
      >
        <header className="ctl-head">
          {player ? (
            <PlayerAvatar
              seat={player.seat}
              mood={player.bankrupt ? "out" : "calm"}
            />
          ) : (
            <span className="ctl-visitor" aria-hidden="true">
              <Icon name="people" size={30} />
            </span>
          )}
          <div className="ctl-who">
            <h1>{player?.name ?? t("Vous regardez", "You are watching")}</h1>
            <p data-mine={mine || undefined}>{status}</p>
          </div>
          {player && cash !== null && (
            <strong className="ctl-cash">
              <CoinIcon />
              <span className="sr-only">{t("Argent : ", "Cash: ")}</span>
              <MoneyCounter
                key={player.seat}
                value={cash}
                playbackRate={moves.playbackRate}
              />
            </strong>
          )}
          <DevicesButton
            tool
            className="icon-button ctl-menu"
            room={room}
            code={credentials.roomCode}
            streamer={streamer}
            display="controller"
            onDisplay={onDisplay}
          />
          <button
            type="button"
            className="icon-button ctl-menu"
            aria-label={t("Menu pause", "Pause menu")}
            aria-haspopup="dialog"
            aria-expanded={pause.open !== null}
            onClick={() => pause.show()}
          >
            <Icon name="pause" size={24} />
          </button>
        </header>
        <div className="ctl-strip" role="status">
          {lost ? (
            <p data-tone="lost">
              <span className="spinner" />
              {t(
                "Reconnexion… Votre place est gardée.",
                "Reconnecting… Your seat is kept.",
              )}
            </p>
          ) : (
            outrun && (
              <p>
                <Icon name="check" size={20} />
                {t(
                  "Déjà répondu sur votre autre appareil.",
                  "Already answered on your other device.",
                )}
              </p>
            )
          )}
        </div>
        <main className="ctl-page" ref={page} data-tab={tab}>
          {tab !== "room" && !pause.open && seatRequests}
          {tab === "play" && play}
          {tab === "cities" &&
            game.players
              .filter((each) => mySeats.includes(each.seat))
              .map((each) => (
                <ControllerCities
                  key={each.seat}
                  state={game}
                  player={each}
                  shared={shared}
                />
              ))}
          {tab === "players" && (
            <ControllerPlayers
              state={game}
              lobby={lobby}
              mySeats={mySeats}
              active={starterHidden || finished ? null : deciding}
              moves={moves}
              clock={{
                deadline: state.matchDeadline,
                finished: state.status === "finished",
                pausedAt:
                  state.pause?.kind === "paused" ? state.pause.startedAt : null,
              }}
            />
          )}
          {tab === "room" && (
            <ControllerRoom
              state={state}
              room={room}
              code={credentials.roomCode}
              streamer={streamer}
              copied={copied}
              onCopy={() => void copyRoom()}
              onGive={give}
              onRules={() => pause.show("rules", false)}
              onSettings={() => pause.show("audio", false)}
              onHelp={onHelp}
              onLeave={onLeave}
            />
          )}
        </main>
        {tab === "play" && read && (
          <ControllerSkip
            key={read.id}
            everybody={step.kept}
            onSkip={() => inStep.tell({ type: "skip", seq: read.context.seq })}
          />
        )}
        <nav
          className="ctl-tabs"
          aria-label={t("Pages de la manette", "Controller pages")}
        >
          {tabs.map(({ id, icon, label }) => {
            const badge = id === "room" ? requests : 0;
            const called = id === "play" && mine && tab !== "play";
            return (
              <button
                key={id}
                type="button"
                aria-current={tab === id ? "page" : undefined}
                data-called={called || undefined}
                aria-label={
                  badge
                    ? t(
                        `${label} · ${badge} demande${badge > 1 ? "s" : ""}`,
                        `${label} · ${badge} request${badge > 1 ? "s" : ""}`,
                      )
                    : called
                      ? t("Jouer · à vous", "Play · your turn")
                      : undefined
                }
                onClick={() => setTab(id)}
              >
                <Icon name={icon} size={26} />
                <span>{label}</span>
                {badge > 0 && (
                  <b className="ctl-badge" aria-hidden="true">
                    {badge}
                  </b>
                )}
              </button>
            );
          })}
        </nav>
        <div className="ctl-news">
          <LeaderNews lobby={lobby} own={own} pawns={pawns} />
          <MatchNews own={own} pawns={pawns} />
        </div>
      </div>
      {pause.open && (
        <PauseMenu
          controller
          initialSettingsTab={pause.open.tab}
          rules={{ config, disabled: true, onChange: () => {} }}
          requests={seatRequests || undefined}
          willPause={pause.open.pauses}
          game={state}
          mySeats={mySeats}
          otherDevice={hasOtherDevice(lobby, own)}
          blocked={waitsForRoom}
          solo={pause.solo}
          error={room.error}
          onRequestPause={() => {
            if (pause.seat !== null)
              room.act({ type: "RequestPause" }, pause.seat);
          }}
          onVote={(seat, accept) =>
            room.act({ type: "VotePause", accept }, seat)
          }
          onResume={() => {
            if (pause.seat !== null)
              room.act({ type: "ResumeGame" }, pause.seat);
            pause.close();
          }}
          onClose={pause.close}
          onLeave={() => {
            pause.close();
            onLeave();
          }}
          onViewReset={onViewReset}
          zoomAvailable={false}
          streamer={streamer}
          onStreamerChange={onStreamerChange}
          connection={room.connection}
          ping={cloudflarePing}
          roomDebug={room.roomDebug}
          ownSeat={own}
          onDebugActiveChange={onDebugActiveChange}
          bank={{
            received: state.bankReceived,
            paidOut: state.bankPaidOut,
            balance: state.bankReceived - state.bankPaidOut,
          }}
        />
      )}
      {giving && lobby && (
        <GiveSeat
          gift={giving}
          lobby={lobby}
          pawns={pawns}
          disabled={offline}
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
    </LightPictures.Provider>
  );
}

/** A phone used alone, without anything that shows the board. */
function NoBoard({ onBoard }: { onBoard: () => void }) {
  const { t } = useLocale();
  const [closed, setClosed] = useState(false);
  if (closed) return null;
  return (
    <aside className="ctl-noboard">
      <p>
        {t(
          "Aucune télé n’affiche cette partie. Vous ne voyez pas le plateau ?",
          "No TV shows this game. Can’t see the board?",
        )}
      </p>
      <div>
        <button type="button" className="button ink" onClick={onBoard}>
          <Icon name="board" size={22} />
          {t("Voir le plateau ici", "Show the board here")}
        </button>
        <button
          type="button"
          className="text-button"
          onClick={() => setClosed(true)}
        >
          {t("Je le vois", "I can see it")}
        </button>
      </div>
    </aside>
  );
}

/** The others follow the city this player is looking at, as from the board. */
function useLook(
  asked: Parameters<typeof lookedAt>[0] | null,
  choice: Choice,
  paused: boolean,
  consider: (tile: number | null, seat: Seat) => void,
) {
  const sent = useRef<string | null>(null);
  const tile = asked ? lookedAt(asked, choice) : null;
  useEffect(() => {
    if (paused) return;
    if (asked === null) {
      sent.current = null;
      return;
    }
    const look = newLook(sent.current, asked, tile);
    if (look === null) return;
    const timer = setTimeout(() => {
      sent.current = look;
      consider(tile, asked.seat);
    }, 90);
    return () => clearTimeout(timer);
  }, [asked, tile, paused, consider]);
}

/** A tap in the hand when it is one's turn, on the phones that can. */
function useBuzz(asked: object | null, still: boolean) {
  useEffect(() => {
    if (asked && !still && !document.hidden) navigator.vibrate?.(35);
  }, [asked, still]);
}

/** True for a moment each time `count` goes up. */
function useNews(count: number, ms: number): boolean {
  const [seen, setSeen] = useState(count);
  useEffect(() => {
    if (count === seen) return;
    const timer = setTimeout(() => setSeen(count), ms);
    return () => clearTimeout(timer);
  }, [count, seen, ms]);
  return count !== seen;
}

/** True for a moment once what had this number is there no more. */
function useGone(id: number | null, ms: number): boolean {
  const [last, setLast] = useState(id);
  useEffect(() => {
    if (id === last) return;
    if (last === null) return setLast(id);
    const timer = setTimeout(() => setLast(id), ms);
    return () => clearTimeout(timer);
  }, [id, last, ms]);
  return last !== null && id !== last;
}
