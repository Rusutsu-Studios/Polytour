import { AnimatePresence } from "motion/react";
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import { getBoard, ruleEconomy } from "../../shared/board/index.js";
import {
  type Action,
  boardRule,
  economyRule,
  isLegalAction,
  legalActions,
  type PublicState,
  type Seat,
} from "../../shared/engine/index.js";
import type { RandomnessStatus } from "../../shared/protocol/index.js";
import { useDirector } from "../director/director.js";
import { ofName, useLocale } from "../i18n.js";
import ActionButton from "./ActionButton.js";
import { money, PLAYER_COLORS, tileName } from "./board-display.js";
import { boardPickActions } from "./board-pick.js";
import CityIllustration from "./CityIllustration.js";
import { cardName } from "./chance-display.js";
import DecisionTimer from "./DecisionTimer.js";
import DecisionTray from "./DecisionTray.js";
import {
  actionKey,
  actionLabel,
  cardTargetCopy,
  decisionCopy,
  rollAgainCopy,
  settledSale,
} from "./decision-copy.js";
import { buildShortfall } from "./decision-shortfall.js";
import { catchFocus } from "./keyboard-focus.js";
import PickStrip from "./PickStrip.js";
import RollDice from "./RollDice.js";
import SaleStrip from "./SaleStrip.js";
import SpaceArt from "./SpaceArt.js";
import { saleAction } from "./sale-selection.js";
import { useLasting } from "./useLasting.js";
import "./DecisionPanel.css";
import "./RollButton.css";

/** What a keyboard player answers with first. A tray is a dialog of its own. */
const ANSWER =
  ".roll-button, .decision-resume, .decision-strip:not([data-leaving]) h2";

export type DecisionPanelProps = {
  state: PublicState;
  /** The seat this screen acts for now; null for someone watching. */
  seat: Seat | null;
  /** Names the deciding player when several people share this screen. */
  playerName?: string;
  act: (action: Action) => void;
  blocked: boolean;
  randomness: RandomnessStatus | null;
  selected: number | null;
  /** The properties chosen so far in a forced sale, in the order of the clicks. */
  saleTiles: readonly number[];
  onSelect: (tile: number) => void;
  obscured?: boolean;
  picked: number | null;
  onPick: (tile: number) => void;
  /** Holds the focus of a keyboard player between two answers. */
  place: RefObject<HTMLElement | null>;
  /** What the room asks you while you decide: it stands beside the title. */
  question: ReactNode;
};

/**
 * What the player has to answer now, at the foot of the board: the roll, a tray
 * for a decision to read, a strip for a space to click, or a sale.
 */
export default function DecisionPanel({
  state,
  seat: viewer,
  playerName,
  act,
  blocked,
  randomness,
  saleTiles,
  onSelect,
  obscured = false,
  picked,
  onPick,
  place,
  question,
}: DecisionPanelProps) {
  const { t } = useLocale();
  const { busy, reducedMotion, viewState } = useDirector();
  const [now, setNow] = useState(Date.now());
  const [selection, setSelection] = useState<{
    decision: string;
    action: string;
  } | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const resumeRef = useRef<HTMLButtonElement>(null);
  const obscuredRef = useRef(obscured);
  obscuredRef.current = obscured;
  const pending = state.pending;
  const decisionSeat = pending?.seat ?? state.activeSeat;
  // Previews take the deciding player's view for someone only watching.
  const seat = viewer ?? decisionSeat;
  const active = state.players.find((player) => player.seat === decisionSeat);
  const ownTurn =
    viewer !== null &&
    decisionSeat === viewer &&
    !active?.bankrupt &&
    state.status === "active";
  const named = (text: string) =>
    playerName ? `${playerName} · ${text}` : text;
  const rngBusy = randomness !== null && randomness.status !== "resolved";
  // The dice answer in a tenth of a second: only a real wait is announced.
  const rngLong = useLasting(rngBusy, 500);
  const decisionKey = `${pending?.kind ?? "roll"}:${decisionSeat}:${pending?.deadline ?? 0}:${pending && "tile" in pending ? pending.tile : ""}`;
  const actions = ownTurn ? legalActions(state, seat) : [];
  const decline = actions.find((action) => action.type === "Decline");
  const unavailableReason = blocked
    ? t(
        "Attendez la fin de l’action ou la reconnexion au serveur.",
        "Wait for the current action to finish or for the server to reconnect.",
      )
    : t(
        "Choisissez une propriété en surbrillance sur le plateau.",
        "Choose a highlighted property on the board.",
      );
  const countdown = pending
    ? Math.max(
        0,
        Math.ceil(
          (pending.deadline -
            (state.pause?.kind === "paused" ? state.pause.startedAt : now)) /
            1000,
        ),
      )
    : 0;
  const trayPending =
    ownTurn &&
    (pending?.kind === "buy" ||
      pending?.kind === "build" ||
      pending?.kind === "buyout" ||
      pending?.kind === "island" ||
      pending?.kind === "rent-card")
      ? pending
      : null;
  const trayTile =
    trayPending && "tile" in trayPending ? trayPending.tile : null;
  const trayOpen =
    trayPending !== null &&
    !busy &&
    !rngBusy &&
    !obscured &&
    dismissed !== decisionKey;
  // Not even the next level fits the budget: passing is the only choice left,
  // so it becomes the tray's main action.
  const shortfall = ownTurn ? buildShortfall(state) : null;
  const suggested = shortfall
    ? decline
    : (actions.find((action) => action.type !== "Decline") ?? decline);
  const selectedAction =
    (selection?.decision === decisionKey
      ? actions.find((action) => actionKey(action) === selection.action)
      : undefined) ?? suggested;

  const [kindTitle, kindDescription] = decisionCopy(pending?.kind ?? "roll");
  let title = kindTitle;
  let description = kindDescription;
  if (pending?.kind === "island") {
    const left = Math.max(
      0,
      ruleEconomy(economyRule(state.config)).islandMaxFailedEscapes -
        (active?.islandTurns ?? 0),
    );
    const plural = left === 1 ? "" : "s";
    description = `${
      state.config.escapeCard === true
        ? t(
            `Faites un double, utilisez votre carte d’évasion ou payez ${money(pending.fee)} pour repartir.`,
            `Roll doubles, use your escape card or pay ${money(pending.fee)} to leave.`,
          )
        : t(
            `Faites un double ou payez ${money(pending.fee)} pour repartir.`,
            `Roll doubles or pay ${money(pending.fee)} to leave.`,
          )
    } ${t(
      `Vous serez libéré après ${left} lancer${plural} raté${plural} supplémentaire${plural}.`,
      `You are released after ${left} more failed roll${plural}.`,
    )}`;
  } else if (pending?.kind === "card-target") {
    title = cardName(pending.card);
    description =
      pending.card === "Land Swap" && pending.sourceTile !== undefined
        ? t(
            `Votre ville ${ofName(tileName(pending.sourceTile, state.config))} sera échangée avec la ville choisie. Les constructions restent sur chaque propriété.`,
            `Your city of ${tileName(pending.sourceTile, state.config)} will be swapped for the selected city. Buildings stay on each property.`,
          )
        : cardTargetCopy(state, pending.card, pending.seat);
  } else if (
    pending?.kind === "buy" &&
    getBoard(state.config)[pending.tile].kind === "resort"
  ) {
    title = t("Acheter une plage", "Buy a beach");
  } else if (pending?.kind === "host" && decline) {
    const fee = money(ruleEconomy(economyRule(state.config)).championshipFee);
    description = t(
      `Déplacer le championnat coûte ${fee}, le renouveler est gratuit. Chaque édition ajoute ×1 au loyer de la ville hôte.`,
      `Moving the championship costs ${fee}; renewing it is free. Each edition adds ×1 to the host city’s rent.`,
    );
  } else if (pending?.kind === "roll" && pending.again) {
    title = rollAgainCopy(pending.again);
  } else if (shortfall) {
    title = t("Travaux hors budget", "Can’t afford to build");
    description = t(
      `Pas assez d’argent pour construire : il vous manque ${money(shortfall.missing)}.`,
      `Not enough cash to build: you are ${money(shortfall.missing)} short.`,
    );
  }

  useEffect(() => {
    if (state.pause?.kind === "paused") return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [state.pause?.kind]);
  useEffect(() => {
    if (dismissed === decisionKey && !trayOpen && !obscuredRef.current)
      resumeRef.current?.focus();
  }, [dismissed, decisionKey, trayOpen]);
  // After every render: whatever just closed, somebody playing by keyboard
  // finds the focus on the next answer, or where it will appear.
  useEffect(() => {
    const waiting = place.current;
    catchFocus(waiting?.querySelector<HTMLElement>(ANSWER) ?? waiting, waiting);
  });
  function confirm(action: Action | undefined) {
    if (action && !blocked && ownTurn && isLegalAction(state, seat, action))
      act(action);
  }

  // Clicking a property on the board puts it up for sale.
  const selling = ownTurn && pending?.kind === "sell" && !busy && !rngBusy;
  const sale = selling ? saleAction(saleTiles) : undefined;
  const pickPending =
    ownTurn &&
    !busy &&
    !rngBusy &&
    (pending?.kind === "travel" ||
      pending?.kind === "host" ||
      pending?.kind === "card-target")
      ? pending
      : null;
  const choices = pickPending ? boardPickActions(state, seat) : [];
  // While animations play, name the player the board is showing, not the
  // server's next one: a purchase still animates after the turn has passed.
  const shownSeat =
    busy && viewState
      ? (viewState.pending?.seat ?? viewState.activeSeat)
      : decisionSeat;
  const shownName =
    state.players.find((player) => player.seat === shownSeat)?.name ??
    t("Votre adversaire", "Your opponent");
  const statusTitle = rngBusy
    ? randomness?.status === "error"
      ? t("Le lancer se fait attendre", "Waiting for the dice")
      : t("Les dés se préparent", "Preparing the dice")
    : ownTurn && !busy
      ? named(title)
      : viewer !== null && shownSeat === viewer
        ? t("Votre tour", "Your turn")
        : t(`${shownName} joue`, `${shownName} is playing`);
  const waitingForDice = (
    <section
      className="decision-panel decision-compact decision-wait tray-piece"
      data-kind={pending?.kind ?? "roll"}
      data-own={ownTurn}
      data-busy="true"
      aria-labelledby="decision-heading"
    >
      <h2 id="decision-heading">{statusTitle}</h2>
      {randomness?.commitment?.mode === "drand" && (
        <p>
          {t(
            "Le serveur attend le signal drand annoncé et vérifie sa signature.",
            "Waiting for the announced drand beacon and verifying its signature.",
          )}
        </p>
      )}
      <div className="rng-wait" role="status">
        <span className="spinner" />
        {randomness?.commitment?.round
          ? t(
              `Signal drand #${randomness.commitment.round}`,
              `Drand beacon #${randomness.commitment.round}`,
            )
          : t("Tirage serveur…", "Rolling dice…")}
      </div>
    </section>
  );
  // Someone else's turn, or an animation in progress: the board and the active
  // HUD already show it, so the bottom of the screen stays empty.
  const watching = (
    <p className="sr-only" role="status">
      {statusTitle}
    </p>
  );
  // The rolling player's clock is the ring around their medallion.
  const rolling = !pending || pending.kind === "roll";
  const again = pending?.kind === "roll" ? pending.again : undefined;
  const answering = (
    <section
      className="decision-panel decision-compact"
      data-kind={pending?.kind ?? "roll"}
      data-again={again}
      data-own="true"
      data-busy="false"
      aria-labelledby="decision-heading"
    >
      {/* Rolling once more is good news: said right where they roll. */}
      <h2
        id="decision-heading"
        className={again ? "roll-again toy-tag" : "sr-only"}
      >
        {statusTitle}
      </h2>
      {rolling && pending && (
        <span
          className="sr-only"
          role="timer"
          aria-label={t(
            `${countdown} secondes pour lancer`,
            `${countdown} seconds to roll`,
          )}
        >
          {countdown}s
        </span>
      )}
      <div className="decision-actions">
        {rolling ? (
          actions.map((action) => (
            <ActionButton
              type="button"
              key={actionKey(action)}
              className="button primary roll-button"
              aria-label={actionLabel(action, state)}
              // Sinks and waits: the dice usually fly before anyone notices.
              waiting={blocked}
              waitingReason={unavailableReason}
              onClick={() => act(action)}
            >
              <RollDice />
              {action.type === "Roll"
                ? t("Lancer", "Roll")
                : actionLabel(action, state)}
            </ActionButton>
          ))
        ) : (
          <button
            ref={resumeRef}
            type="button"
            className="button primary decision-resume"
            onClick={() => setDismissed(null)}
          >
            <span className="decision-resume-art">
              {trayTile === null ? (
                <SpaceArt kind="island" />
              ) : (
                <CityIllustration
                  tile={trayTile}
                  boardRule={boardRule(state.config)}
                  level={
                    state.properties.find((each) => each.tile === trayTile)
                      ?.level ?? 0
                  }
                  color={
                    PLAYER_COLORS[
                      state.properties.find((each) => each.tile === trayTile)
                        ?.owner ?? seat
                    ]
                  }
                />
              )}
            </span>
            <span className="decision-resume-text">
              {title}
              <small>{t("Reprendre le choix", "Resume decision")}</small>
            </span>
            <DecisionTimer seconds={countdown} />
          </button>
        )}
      </div>
    </section>
  );
  return (
    <>
      <AnimatePresence>
        {trayPending && trayOpen && (
          <DecisionTray
            key={decisionKey}
            state={state}
            pending={trayPending}
            seat={seat}
            title={named(title)}
            description={description}
            countdown={countdown}
            actions={actions}
            selectedAction={selectedAction}
            blocked={blocked}
            unavailableReason={unavailableReason}
            reducedMotion={reducedMotion}
            decisionKey={decisionKey}
            obscured={obscuredRef}
            question={question}
            onChoose={(action) => {
              setSelection({
                decision: decisionKey,
                action: actionKey(action),
              });
              if ("tile" in action) onSelect(action.tile);
            }}
            onConfirm={() => confirm(selectedAction)}
            onDecline={act}
            onDismiss={() => setDismissed(decisionKey)}
          />
        )}
        {selling && (
          <SaleStrip
            key="sale"
            state={state}
            seat={seat}
            named={named}
            settled={settledSale(state)}
            countdown={countdown}
            decline={decline}
            tiles={saleTiles}
            selected={sale}
            blocked={blocked}
            unavailableReason={unavailableReason}
            reducedMotion={reducedMotion}
            question={question}
            onConfirm={() => confirm(sale)}
            act={act}
          />
        )}
        {pickPending && (
          <PickStrip
            key={decisionKey}
            state={state}
            pending={pickPending}
            seat={seat}
            title={named(title)}
            instruction={description}
            countdown={countdown}
            actions={actions}
            choices={choices}
            picked={choices.find((action) => action.tile === picked)}
            blocked={blocked}
            unavailableReason={unavailableReason}
            reducedMotion={reducedMotion}
            question={question}
            onPick={onPick}
            act={act}
          />
        )}
      </AnimatePresence>
      {trayOpen || selling || pickPending
        ? null
        : rngBusy && (rngLong || !rolling)
          ? waitingForDice
          : ownTurn && !busy
            ? answering
            : watching}
    </>
  );
}
