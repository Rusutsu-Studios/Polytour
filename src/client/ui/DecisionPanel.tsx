import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { getBoard, ruleEconomy } from "../../shared/board/index.js";
import {
  type Action,
  economyRule,
  legalActions,
  type PublicState,
  type Seat,
} from "../../shared/engine/index.js";
import type { RandomnessStatus } from "../../shared/protocol/index.js";
import { useDirector } from "../director/director.js";
import { useLocale } from "../i18n.js";
import ActionButton from "./ActionButton.js";
import { money, tileName } from "./board-display.js";
import { boardPickActions, isBoardPick } from "./board-pick.js";
import { cardName } from "./chance-display.js";
import {
  actionKey,
  actionLabel,
  actionPrice,
  cardTargetCopy,
  decisionCopy,
  decisionKey,
} from "./decision-copy.js";
import { buildShortfall } from "./decision-shortfall.js";
import { useAnswerFocus } from "./focus.js";
import Icon from "./Icon.js";
import PickSheet from "./PickSheet.js";
import PlaceDecision from "./PlaceDecision.js";
import { useSheetSide } from "./PlaceSheet.js";
import SaleSheet from "./SaleSheet.js";
import type { SheetDock, SheetSide } from "./sheet-dock.js";
import "./DecisionPanel.css";

export type DecisionPanelProps = {
  state: PublicState;
  /** The seat this screen acts for now; null for someone watching. */
  seat: Seat | null;
  /** Names the deciding player when several people share this screen. */
  playerName?: string;
  act: (action: Action) => void;
  blocked: boolean;
  /** The server cannot be reached for now. */
  offline?: boolean;
  randomness: RandomnessStatus | null;
  selected: number | null;
  obscured?: boolean;
  picked: number | null;
  onPick: (tile: number) => void;
  /** The board already makes room on this side: a sheet opens there too. */
  dockedSide: SheetSide | null;
  /** Who starts is a surprise: nobody's turn is named yet. */
  startHidden?: boolean;
  /** Where a decision sheet docks, so the board can step aside for it. */
  onDock: (dock: SheetDock | null) => void;
  /** The decision the player has put aside to look around, by its key. */
  setAside: string | null;
  onSetAside: (key: string | null) => void;
  /** The board beside the sheet of a place was pressed. */
  onPressBeside: (x: number, y: number) => void;
};

/** What the local player has to answer now, or whose turn it is. */
export default function DecisionPanel({
  state,
  seat: viewer,
  playerName,
  act,
  blocked,
  offline = false,
  randomness,
  selected,
  obscured = false,
  picked,
  onPick,
  dockedSide,
  startHidden = false,
  onDock,
  setAside,
  onSetAside,
  onPressBeside,
}: DecisionPanelProps) {
  const { t } = useLocale();
  const { busy, viewState } = useDirector();
  const [now, setNow] = useState(Date.now());
  const [choice, setChoice] = useState<{
    decision: string;
    action: string;
  } | null>(null);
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
  const key = decisionKey(state);
  const actions = ownTurn ? legalActions(state, seat) : [];
  const decline = actions.find((action) => action.type === "Decline");
  // Not even the next level fits the budget: passing is the only choice left,
  // so it becomes the main action.
  const shortfall = ownTurn ? buildShortfall(state) : null;
  const fallback = shortfall
    ? decline
    : actions.find((action) => action.type !== "Decline");
  const selectedAction =
    choice?.decision === key
      ? (actions.find((action) => actionKey(action) === choice.action) ??
        fallback)
      : fallback;
  const price = selectedAction ? actionPrice(selectedAction, state) : null;
  const unavailableReason = blocked
    ? t(
        "Attendez la fin de l’action ou la reconnexion au serveur.",
        "Wait for the current action to finish or for the server to reconnect.",
      )
    : t(
        "Choisissez une propriété en surbrillance sur le plateau.",
        "Choose a highlighted property on the board.",
      );
  const answering = ownTurn && !busy && !rngBusy;
  const sheetPending =
    answering &&
    !obscured &&
    setAside !== key &&
    (pending?.kind === "buy" ||
      pending?.kind === "build" ||
      pending?.kind === "buyout" ||
      pending?.kind === "island" ||
      pending?.kind === "rent-card")
      ? pending
      : null;
  const boardPending =
    answering &&
    (pending?.kind === "travel" ||
      pending?.kind === "host" ||
      pending?.kind === "card-target" ||
      pending?.kind === "sell")
      ? pending
      : null;
  // A decision about a place docks opposite it; one answered on the board
  // docks opposite the pawn, and never moves while the player looks around.
  // Linked decisions keep one side: the board is then already out of the way.
  const opposite = useSheetSide(
    pending && "tile" in pending ? pending.tile : (active?.position ?? 0),
    key,
  );
  const dock = sheetPending ? "sheet" : boardPending ? "corner" : null;
  const side = dockedSide ?? opposite;
  useLayoutEffect(() => {
    onDock(dock && { side, compact: dock === "corner" });
    return () => onDock(null);
  }, [dock, side, onDock]);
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
  const [title, description] = ((): readonly [string, string] => {
    const rules = ruleEconomy(economyRule(state.config));
    switch (pending?.kind) {
      case "island": {
        const rolls = Math.max(
          0,
          rules.islandMaxFailedEscapes - (active?.islandTurns ?? 0),
        );
        const plural = rolls === 1 ? "" : "s";
        return [
          decisionCopy("island")[0],
          `${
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
            `Vous serez libéré après ${rolls} lancer${plural} raté${plural} supplémentaire${plural}.`,
            `You are released after ${rolls} more failed roll${plural}.`,
          )}`,
        ];
      }
      case "card-target":
        return [
          cardName(pending.card),
          pending.card === "Land Swap" && pending.sourceTile !== undefined
            ? t(
                `Votre ville de ${tileName(pending.sourceTile, state.config)} sera échangée avec la ville choisie. Les constructions restent sur chaque propriété.`,
                `Your city of ${tileName(pending.sourceTile, state.config)} will be swapped for the selected city. Buildings stay on each property.`,
              )
            : cardTargetCopy(state, pending.card, pending.seat),
        ];
      case "buy":
        return getBoard(state.config)[pending.tile].kind === "resort"
          ? [t("Acheter une plage", "Buy a beach"), ""]
          : decisionCopy("buy");
      case "host":
        return decline
          ? [
              decisionCopy("host")[0],
              t(
                `Déplacer le championnat coûte ${money(rules.championshipFee)}, le renouveler est gratuit. Chaque édition ajoute ×1 au loyer de la ville hôte.`,
                `Moving the championship costs ${money(rules.championshipFee)}; renewing it is free. Each edition adds ×1 to the host city’s rent.`,
              ),
            ]
          : decisionCopy("host");
      case "build":
        return shortfall
          ? [
              t("Travaux hors budget", "Can’t afford to build"),
              t(
                `Pas assez d’argent pour construire : il vous manque ${money(shortfall.missing)}.`,
                `Not enough cash to build: you are ${money(shortfall.missing)} short.`,
              ),
            ]
          : decisionCopy("build");
      default:
        return decisionCopy(pending?.kind ?? "roll");
    }
  })();
  useEffect(() => {
    if (state.pause?.kind === "paused") return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [state.pause?.kind]);
  const open = sheetPending !== null;
  // A key press is enough to roll, or to start choosing on the board.
  useAnswerFocus(answering && !open && !startHidden && !obscured ? key : null);
  useEffect(() => {
    if (setAside === key && !open && !obscuredRef.current)
      resumeRef.current?.focus();
  }, [setAside, key, open]);

  if (sheetPending)
    return (
      <PlaceDecision
        key={key}
        state={state}
        pending={sheetPending}
        seat={seat}
        decisionKey={key}
        context={named(title)}
        description={description}
        shortfall={shortfall}
        actions={actions}
        selectedAction={selectedAction}
        countdown={countdown}
        side={side}
        blocked={blocked}
        offline={offline}
        unavailableReason={unavailableReason}
        obscured={obscuredRef}
        onChoose={(action) =>
          setChoice({ decision: key, action: actionKey(action) })
        }
        onConfirm={() => {
          if (selectedAction && !blocked) act(selectedAction);
        }}
        onDecline={act}
        onDismiss={() => onSetAside(key)}
        onPressBeside={onPressBeside}
      />
    );
  if (boardPending?.kind === "sell")
    return (
      <SaleSheet
        state={state}
        seat={seat}
        named={named}
        actions={actions}
        selected={selected}
        countdown={countdown}
        side={side}
        blocked={blocked}
        offline={offline}
        unavailableReason={unavailableReason}
        act={act}
      />
    );
  if (boardPending && isBoardPick(state)) {
    const choices = boardPickActions(state, seat);
    return (
      <PickSheet
        state={state}
        pending={boardPending}
        seat={seat}
        title={named(title)}
        hint={
          boardPending.kind === "travel" && choices.length === 0
            ? t(
                `Il faut ${money(boardPending.fee)} pour voyager. Lancez les dés pour continuer.`,
                `Travel costs ${money(boardPending.fee)}. Roll the dice to continue.`,
              )
            : description
        }
        choices={choices}
        picked={choices.find((action) => action.tile === picked)}
        freeRoll={actions.find((action) => action.type === "Roll")}
        decline={decline}
        countdown={countdown}
        side={side}
        blocked={blocked}
        offline={offline}
        unavailableReason={unavailableReason}
        onPick={onPick}
        act={act}
      />
    );
  }

  // While animations play, name the player the board is showing, not the
  // server's next one: a purchase still animates after the turn has passed.
  const shownSeat =
    busy && viewState
      ? (viewState.pending?.seat ?? viewState.activeSeat)
      : decisionSeat;
  const shownName = state.players.find(
    (player) => player.seat === shownSeat,
  )?.name;
  const statusTitle = rngBusy
    ? randomness?.status === "error"
      ? t("Le lancer se fait attendre", "Waiting for the dice")
      : t("Les dés se préparent", "Preparing the dice")
    : answering
      ? named(title)
      : viewer !== null && shownSeat === viewer
        ? t("Votre tour", "Your turn")
        : t(
            `${shownName ?? t("Votre adversaire", "Your opponent")} joue`,
            `${shownName ?? t("Votre adversaire", "Your opponent")} is playing`,
          );
  // Someone else's turn is named where your own button will be. Your own
  // animations need no words: the board shows them.
  if (startHidden) return null;
  if (!rngBusy && !answering)
    return (
      <p
        className={
          viewer !== null && shownSeat === viewer ? "sr-only" : "turn-note"
        }
        role="status"
      >
        {statusTitle}
      </p>
    );
  return (
    <section
      className="decision-panel decision-compact"
      data-kind={pending?.kind ?? "roll"}
      data-own={ownTurn}
      data-busy={busy || rngBusy}
      aria-labelledby="decision-heading"
    >
      {answering && pending?.kind === "roll" && (
        // The rolling player's clock is the bar on their own card.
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
      <h2
        id="decision-heading"
        // A single button says the same words itself.
        className={rngBusy ? undefined : "sr-only"}
      >
        {statusTitle}
      </h2>
      {rngBusy && randomness?.commitment?.mode === "drand" && (
        <p>
          {t(
            "Le serveur attend le signal drand annoncé et vérifie sa signature.",
            "Waiting for the announced drand beacon and verifying its signature.",
          )}
        </p>
      )}
      {rngBusy && (
        <div className="rng-wait" role="status">
          <span className="spinner" />
          {randomness?.commitment?.round
            ? t(
                `Signal drand #${randomness.commitment.round}`,
                `Drand beacon #${randomness.commitment.round}`,
              )
            : t("Tirage serveur…", "Rolling dice…")}
        </div>
      )}
      {answering && (
        <div className="decision-actions">
          {pending && pending.kind !== "roll" ? (
            <button
              ref={resumeRef}
              type="button"
              className="button secondary decision-resume"
              onClick={() => onSetAside(null)}
            >
              <span>
                {t("Reprendre le choix", "Resume decision")}
                <small>
                  {[
                    "tile" in pending && pending.tile !== undefined
                      ? tileName(pending.tile, state.config)
                      : null,
                    // Without a price, say what the choice is about.
                    price === null ? title : money(price),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              </span>
              <span
                className="decision-dock-timer"
                role="timer"
                data-urgent={countdown <= 10}
              >
                {countdown}s
              </span>
            </button>
          ) : (
            actions.map((action) => (
              <ActionButton
                type="button"
                key={actionKey(action)}
                className="button primary roll-button"
                aria-label={actionLabel(action, state)}
                disabled={blocked}
                disabledReason={unavailableReason}
                onClick={() => act(action)}
              >
                <Icon name="dice" size={24} />
                {actionLabel(action, state)}
              </ActionButton>
            ))
          )}
        </div>
      )}
    </section>
  );
}
