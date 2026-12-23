import {
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { getBoard, ruleEconomy } from "../../shared/board/index.js";
import type { BuildLevel } from "../../shared/board/types.js";
import {
  type Action,
  actionCost,
  buyoutPriceAt,
  economyRule,
  getProperty,
  maxBuildLevel,
  type PublicState,
  previewPropertyRent,
  rentCardPayment,
  type Seat,
} from "../../shared/engine/index.js";
import { useLocale } from "../i18n.js";
import ActionButton from "./ActionButton.js";
import { levelName, money, PLAYER_COLORS, tileName } from "./board-display.js";
import CardArt from "./CardArt.js";
import { ChoiceRow, ChoiceRows, stepChoice } from "./ChoiceRows.js";
import { cardName } from "./chance-display.js";
import {
  actionKey,
  actionLabel,
  confirmLabel,
  futureRentEffects,
} from "./decision-copy.js";
import type { BuildShortfall } from "./decision-shortfall.js";
import { restoreFocus } from "./focus.js";
import Icon from "./Icon.js";
import {
  DecisionTimer,
  type Figure,
  Figures,
  PlacePicture,
  RentEffects,
  typeset,
  WaitingLabel,
} from "./PlaceSheet.js";
import { usePressBeside } from "./press-beside.js";
import type { SheetSide } from "./sheet-dock.js";
import { useSheetMotion } from "./sheet-motion.js";

type ConstructionAction = Extract<Action, { type: "Buy" | "Build" }>;
/** The decisions answered on the sheet itself, never on the board. */
export type PlacePending = Extract<
  NonNullable<PublicState["pending"]>,
  { kind: "buy" | "build" | "buyout" | "island" | "rent-card" }
>;

/** The place sheet: where the pawn stands, what it costs, and one answer. */
export default function PlaceDecision({
  state,
  pending,
  seat,
  decisionKey,
  context,
  description,
  shortfall,
  actions,
  selectedAction,
  countdown,
  side,
  blocked,
  offline,
  unavailableReason,
  obscured,
  onChoose,
  onConfirm,
  onDecline,
  onDismiss,
  onPressBeside,
}: {
  state: PublicState;
  pending: PlacePending;
  seat: Seat;
  decisionKey: string;
  /** What is being decided, under the name of the place. */
  context: string;
  description: string;
  shortfall: BuildShortfall | null;
  actions: readonly Action[];
  selectedAction: Action | undefined;
  countdown: number;
  side: SheetSide;
  blocked: boolean;
  /** The server cannot be reached: the answer waits for the connection. */
  offline: boolean;
  unavailableReason: string;
  /** The pause menu covers the match: focus is its business then. */
  obscured: RefObject<boolean>;
  onChoose: (action: Action) => void;
  onConfirm: () => void;
  onDecline: (action: Action) => void;
  onDismiss: () => void;
  /** The board beside the sheet was pressed at this point of the window. */
  onPressBeside: (x: number, y: number) => void;
}) {
  const { t } = useLocale();
  const beside = usePressBeside(onPressBeside);
  // The city is yours in the picture as soon as you say so: the flag is
  // planted while the server answers. It would take it back on a refusal.
  const [taken, setTaken] = useState(false);
  useEffect(() => {
    if (!blocked) setTaken(false);
  }, [blocked]);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useSheetMotion(dialogRef, side);
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previousFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    dialog.showModal();
    headingRef.current?.focus({ preventScroll: true });
    return () => {
      dialog.close();
      if (!obscured.current) restoreFocus(previousFocus);
    };
  }, [obscured]);

  const player = state.players.find((candidate) => candidate.seat === seat);
  const cash = player?.cash ?? 0;
  const island = pending.kind === "island";
  const tile = island ? (player?.position ?? 0) : pending.tile;
  const property = getProperty(state, tile);
  const resort = getBoard(state.config)[tile].kind === "resort";
  const construction = pending.kind === "buy" || pending.kind === "build";
  const owner = state.players.find(
    (candidate) => candidate.seat === property?.owner,
  );
  const decline = actions.find((action) => action.type === "Decline");
  const level: BuildLevel =
    selectedAction && "level" in selectedAction
      ? selectedAction.level
      : (property?.level ?? 0);
  const cost = !selectedAction
    ? 0
    : pending.kind === "rent-card"
      ? rentCardPayment(
          pending.amount,
          selectedAction.type === "UseRentCard" ? selectedAction.card : null,
        )
      : actionCost(state, selectedAction);

  // Prices and rents stand in the rows and on the button. What is left to say
  // is what the choice changes: the purse, and what a rival would have to pay.
  const takes = construction || pending.kind === "buyout";
  const remaining: Figure = {
    label: t("Argent restant", "Cash remaining"),
    value: money(cash - cost),
    balance: true,
    tone: cash < cost ? "loss" : undefined,
  };
  const newRent: Figure = {
    label: t("Nouveau loyer", "New rent"),
    value: money(previewPropertyRent(state, tile, seat, level)),
  };
  const buyout = buyoutPriceAt(state, tile, level);
  const figures: Figure[] = shortfall
    ? [
        {
          label: t("Coût des travaux", "Building cost"),
          value: money(shortfall.cost),
        },
        { label: t("Votre argent", "Your cash"), value: money(shortfall.cash) },
        {
          label: t("Il vous manque", "Short by"),
          value: money(shortfall.missing),
          balance: true,
          tone: "loss",
        },
      ]
    : pending.kind === "rent-card"
      ? [{ label: t("À payer", "Amount due"), value: money(cost) }, remaining]
      : construction
        ? [
            ...(resort ? [newRent] : []),
            {
              label: t("Rachat par un adversaire", "Opponent buyout"),
              value:
                buyout === null ? t("Protégé", "Protected") : money(buyout),
            },
            remaining,
          ]
        : pending.kind === "buyout"
          ? [newRent, remaining]
          : [
              cost > 0
                ? remaining
                : {
                    label: t("Votre argent", "Your cash"),
                    value: money(cash),
                    balance: true,
                  },
            ];

  return createPortal(
    <dialog
      ref={dialogRef}
      className="place-sheet surface decision-panel decision-popup"
      data-kind={pending.kind}
      data-side={side}
      data-decision={decisionKey}
      data-own="true"
      data-busy={blocked}
      data-taken={taken && takes}
      aria-labelledby="decision-heading"
      aria-describedby={description ? "decision-description" : undefined}
      aria-busy={blocked}
      onKeyDown={(event) => {
        if (event.key === "Escape") event.stopPropagation();
        // The title holds the focus when the sheet opens.
        if (event.target === headingRef.current) stepChoice(event);
      }}
      {...beside}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onDismiss();
      }}
    >
      <div className="place-image">
        <PlacePicture
          state={state}
          tile={tile}
          level={level}
          color={
            island
              ? undefined
              : PLAYER_COLORS[
                  construction || (taken && takes)
                    ? seat
                    : (owner?.seat ?? seat)
                ]
          }
          flag={pending.kind === "buy" && !taken ? null : !island}
          className={island ? "decision-island-art" : "city-art"}
        />
      </div>
      <header className="place-title">
        <h2 ref={headingRef} tabIndex={-1} id="decision-heading">
          {island ? context : tileName(tile, state.config)}
        </h2>
        {!island && (
          <p className="place-context">
            <span className="decision-popup-ribbon">{context}</span>
            {owner && (
              <span className="place-owner">
                <span
                  className="player-dot"
                  style={{ color: PLAYER_COLORS[owner.seat] }}
                  aria-hidden="true"
                />
                <span className="place-owner-name">{owner.name}</span>
                {!resort && (
                  <span className="place-owner-level">
                    {levelName(property?.level ?? 0)}
                  </span>
                )}
              </span>
            )}
          </p>
        )}
      </header>
      <div className="place-controls">
        <DecisionTimer seconds={countdown} />
        <button
          type="button"
          className="icon-button"
          aria-label={t("Réduire le choix", "Minimize the decision")}
          onClick={onDismiss}
        >
          <Icon name="minimize" size={20} />
        </button>
      </div>
      <div className="place-body decision-popup-inner">
        {description && (
          <p
            id="decision-description"
            className={
              shortfall
                ? "place-description decision-shortfall"
                : "place-description"
            }
          >
            {typeset(description)}
          </p>
        )}
        {shortfall && (
          <p className="decision-preview-name">
            {t(
              `Prochain niveau : ${levelName(shortfall.level)}`,
              `Next level: ${levelName(shortfall.level)}`,
            )}
          </p>
        )}
        {(construction || pending.kind === "buyout") && !shortfall && (
          <RentEffects {...futureRentEffects(state, tile, seat)} />
        )}
        <div className="decision-actions">
          {construction && !resort ? (
            <BuildingRows
              state={state}
              pending={pending}
              seat={seat}
              actions={actions}
              selectedAction={selectedAction}
              blocked={blocked}
              unavailableReason={unavailableReason}
              onChoose={onChoose}
            />
          ) : island ? (
            <IslandRows
              state={state}
              seat={seat}
              actions={actions}
              selectedAction={selectedAction}
              blocked={blocked}
              unavailableReason={unavailableReason}
              onChoose={onChoose}
            />
          ) : pending.kind === "rent-card" ? (
            <CardRows
              amount={pending.amount}
              actions={actions}
              selectedAction={selectedAction}
              blocked={blocked}
              unavailableReason={unavailableReason}
              onChoose={onChoose}
            />
          ) : null}
        </div>
      </div>
      <Figures items={figures} className="decision-ledger" />
      <footer className="sheet-footer decision-confirmation">
        {decline && !shortfall && (
          <ActionButton
            type="button"
            className="button quiet"
            disabled={blocked}
            disabledReason={unavailableReason}
            onClick={() => onDecline(decline)}
          >
            {actionLabel(decline, state)}
          </ActionButton>
        )}
        <ActionButton
          type="button"
          className="button primary decision-confirm"
          disabled={blocked || !selectedAction}
          // While the server answers, its own label already says so.
          disabledReason={blocked && !offline ? undefined : unavailableReason}
          onClick={() => {
            setTaken(!offline);
            onConfirm();
          }}
        >
          {blocked ? (
            <WaitingLabel offline={offline} />
          ) : selectedAction ? (
            confirmLabel(selectedAction, state)
          ) : (
            t("Choisir une option", "Choose an option")
          )}
        </ActionButton>
      </footer>
    </dialog>,
    document.body,
  );
}

type RowsProps = {
  actions: readonly Action[];
  selectedAction: Action | undefined;
  blocked: boolean;
  unavailableReason: string;
  onChoose: (action: Action) => void;
};

/**
 * Every level up to the hotel; the ones this player cannot take now stay
 * visible but locked, so the hotel reads as "not yet".
 */
function BuildingRows({
  state,
  pending,
  seat,
  actions,
  selectedAction,
  blocked,
  unavailableReason,
  onChoose,
}: RowsProps & {
  state: PublicState;
  pending: Extract<PlacePending, { kind: "buy" | "build" }>;
  seat: Seat;
}) {
  const { t } = useLocale();
  const staged = state.config.hotelPurchaseRule === "staged-hotels";
  // The same cap legalActions applies; levels within it lack only cash.
  const cap = staged
    ? Math.min(
        pending.maxLevel,
        maxBuildLevel(state, seat, pending.tile, pending.kind === "buy"),
      )
    : pending.maxLevel;
  const first =
    pending.kind === "buy"
      ? 0
      : (getProperty(state, pending.tile)?.level ?? 0) + 1;
  const last = Math.min(
    ruleEconomy(economyRule(state.config)).topLevel,
    Math.max(4, cap),
  );
  const steps: { action: ConstructionAction; legal: boolean }[] = [];
  for (let level = first; level <= last; level++) {
    const legal = actions.find(
      (action): action is ConstructionAction =>
        (action.type === "Buy" || action.type === "Build") &&
        action.level === level,
    );
    steps.push({
      action: legal ?? {
        type: pending.kind === "buy" ? "Buy" : "Build",
        level: level as BuildLevel,
      },
      legal: Boolean(legal),
    });
  }
  /** What a locked level waits for: a short line in its row, a full hint. */
  const lock = (level: BuildLevel): { hint: string; note?: string } => {
    if (level <= cap)
      return { hint: t("Pas assez d’argent", "Not enough cash") };
    const lap = t("Après votre premier tour complet", "After your first lap");
    if (level === 4 && staged) {
      const steps = t(
        "3 maisons, un tour complet, puis revenir ici",
        "three houses, one complete lap, then land here again",
      );
      return {
        note: steps.charAt(0).toUpperCase() + steps.slice(1),
        hint: `${levelName(4)}${t(" : ", ": ")}${steps}`,
      };
    }
    if (level === 4)
      return {
        note: lap,
        hint: t(
          "Hôtel après votre premier tour complet",
          "Hotel after your first complete lap",
        ),
      };
    if (level === 3)
      return {
        note: lap,
        hint: t(
          "3 maisons après votre premier tour complet",
          "Three houses after your first complete lap",
        ),
      };
    return { hint: t("Pas encore disponible", "Not available yet") };
  };
  return (
    <ChoiceRows
      label={t("Choisir une construction", "Choose a building level")}
    >
      {steps.map(({ action, legal }) => {
        const rent = money(
          previewPropertyRent(state, pending.tile, seat, action.level),
        );
        const { hint, note } = legal ? { hint: "" } : lock(action.level);
        return (
          <ChoiceRow
            className="construction-choice"
            key={actionKey(action)}
            locked={!legal}
            data-short={!legal && !note}
            checked={
              legal &&
              selectedAction !== undefined &&
              actionKey(selectedAction) === actionKey(action)
            }
            aria-label={
              legal
                ? t(
                    `${actionLabel(action, state)} · loyer futur ${rent}`,
                    `${actionLabel(action, state)} · future rent ${rent}`,
                  )
                : `${levelName(action.level)} · ${hint}`
            }
            disabled={blocked || !legal}
            disabledReason={legal ? unavailableReason : hint}
            onClick={() => onChoose(action)}
          >
            <span className="place-row-name">{levelName(action.level)}</span>
            <span className="place-row-rent">
              {t("Loyer", "Rent")} {rent}
            </span>
            <strong className="place-row-price">
              {money(actionCost(state, action))}
            </strong>
            {note && <small className="place-row-note">{note}</small>}
          </ChoiceRow>
        );
      })}
    </ChoiceRows>
  );
}

const ISLAND_CHOICES: readonly Action[] = [
  { type: "Roll" },
  { type: "PayIsland" },
  { type: "UseEscapeCard" },
];

function IslandRows({
  state,
  seat,
  actions,
  selectedAction,
  blocked,
  unavailableReason,
  onChoose,
}: RowsProps & { state: PublicState; seat: Seat }) {
  const { t } = useLocale();
  const heldCards = state.players.find(
    (player) => player.seat === seat,
  )?.heldCards;
  const escapeHint = heldCards?.includes("Escape")
    ? t(
        "Cette carte ne peut pas être utilisée maintenant.",
        "This card cannot be used right now.",
      )
    : state.config.escapeCard === true
      ? t(
          "Vous n’avez pas de carte d’évasion. Obtenez-la sur une case Surprise.",
          "You do not have an escape card. Draw one on a Chance space.",
        )
      : t(
          "Les cartes d’évasion ne font pas partie des règles de cette salle.",
          "Escape cards are not part of this room’s rules.",
        );
  return (
    <ChoiceRows
      className="decision-other-choices"
      label={t(
        "Choisir comment quitter l’île",
        "Choose how to leave the Island",
      )}
    >
      {ISLAND_CHOICES.map((action) => {
        const legal = actions.find((choice) => choice.type === action.type);
        const fee = action.type === "PayIsland" && actionCost(state, action);
        return (
          <ChoiceRow
            key={action.type}
            locked={!legal}
            data-short={!legal && action.type === "PayIsland"}
            aria-label={actionLabel(action, state)}
            checked={Boolean(legal) && selectedAction?.type === action.type}
            disabled={blocked || !legal}
            disabledReason={
              blocked
                ? unavailableReason
                : action.type === "UseEscapeCard"
                  ? escapeHint
                  : t("Pas assez d’argent", "Not enough cash")
            }
            onClick={() => legal && onChoose(legal)}
          >
            <span className="place-row-name">
              {action.type === "PayIsland"
                ? t("Payer la traversée", "Pay the fare")
                : actionLabel(action, state)}
            </span>
            {fee !== false && (
              <strong className="place-row-price">{money(fee)}</strong>
            )}
          </ChoiceRow>
        );
      })}
    </ChoiceRows>
  );
}

/** Protection cards, each with what it takes off the rent. */
function CardRows({
  amount,
  actions,
  selectedAction,
  blocked,
  unavailableReason,
  onChoose,
}: RowsProps & { amount: number }) {
  const { t } = useLocale();
  return (
    <ChoiceRows
      className="decision-other-choices"
      label={t("Choisir une carte", "Choose a card")}
    >
      {actions.map((action) =>
        action.type === "UseRentCard" ? (
          <ChoiceRow
            className="place-row--card"
            key={action.card}
            aria-label={cardName(action.card)}
            checked={
              selectedAction !== undefined &&
              actionKey(selectedAction) === actionKey(action)
            }
            disabled={blocked}
            disabledReason={unavailableReason}
            onClick={() => onChoose(action)}
          >
            <CardArt card={action.card} className="place-row-card" />
            <span className="place-row-name">{cardName(action.card)}</span>
            <strong className="place-row-price">
              - {money(amount - rentCardPayment(amount, action.card))}
            </strong>
          </ChoiceRow>
        ) : null,
      )}
    </ChoiceRows>
  );
}
