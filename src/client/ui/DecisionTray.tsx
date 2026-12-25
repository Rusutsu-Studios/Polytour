import { motion } from "motion/react";
import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useLayoutEffect,
  useRef,
} from "react";
import { createPortal } from "react-dom";
import { getBoard } from "../../shared/board/index.js";
import type { BuildLevel } from "../../shared/board/types.js";
import {
  type Action,
  actionCost,
  boardRule,
  buyoutPriceAt,
  cityTopLevel,
  getProperty,
  lapShieldActive,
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
import CityIllustration from "./CityIllustration.js";
import DecisionTimer from "./DecisionTimer.js";
import { actionKey, actionLabel, confirmLabel } from "./decision-copy.js";
import { buildShortfall } from "./decision-shortfall.js";
import Icon from "./Icon.js";
import PlayerAvatar from "./PlayerAvatar.js";
import PriceLabel from "./PriceLabel.js";
import RentEffects from "./RentEffects.js";
import { rentEffects } from "./rent-effects.js";
import SpaceArt, { type SpaceArtKind } from "./SpaceArt.js";
import { TRAY_MOTION } from "./tray-motion.js";
import { useBoardFocus } from "./useBoardFocus.js";
import { useLasting } from "./useLasting.js";
import { useModal } from "./useLeaving.js";
import "./Tray.css";
import "./DecisionTray.css";

type ConstructionAction = Extract<Action, { type: "Buy" | "Build" }>;
export type TrayPending = Extract<
  NonNullable<PublicState["pending"]>,
  { kind: "buy" | "build" | "buyout" | "island" | "rent-card" }
>;
const ISLAND_WAYS: readonly { action: Action; art: SpaceArtKind }[] = [
  { action: { type: "Roll" }, art: "roll" },
  { action: { type: "PayIsland" }, art: "ferry" },
  { action: { type: "UseEscapeCard" }, art: "escape" },
];

/** The levels the rules allow now; legalActions then leaves out what cash denies. */
function ruleCap(state: PublicState, pending: TrayPending, seat: Seat): number {
  if (pending.kind !== "buy" && pending.kind !== "build") return 0;
  return state.config.hotelPurchaseRule === "staged-hotels"
    ? Math.min(
        pending.maxLevel,
        maxBuildLevel(state, seat, pending.tile, pending.kind === "buy"),
      )
    : pending.maxLevel;
}

/**
 * Every level the room allows, up to the hotel; the ones this player cannot
 * take now stay on the table, locked, so they read as "not yet".
 */
function levelSteps(
  state: PublicState,
  pending: TrayPending,
  seat: Seat,
  legal: readonly ConstructionAction[],
): { action: ConstructionAction; legal: boolean }[] {
  if (pending.kind !== "buy" && pending.kind !== "build") return [];
  if (getBoard(state.config)[pending.tile].kind === "resort") return [];
  const first =
    pending.kind === "buy"
      ? 0
      : (getProperty(state, pending.tile)?.level ?? 0) + 1;
  const last = Math.min(
    cityTopLevel(state.config),
    Math.max(4, ruleCap(state, pending, seat)),
  );
  const steps: { action: ConstructionAction; legal: boolean }[] = [];
  for (let level = first; level <= last; level++) {
    const action = legal.find((choice) => choice.level === level);
    steps.push({
      action: action ?? {
        type: pending.kind === "buy" ? "Buy" : "Build",
        level: level as BuildLevel,
      },
      legal: Boolean(action),
    });
  }
  return steps;
}

/** The decisions that need reading: buy, build, buy out, leave the island, rent. */
export default function DecisionTray({
  state,
  pending,
  seat,
  title,
  description,
  countdown,
  actions,
  selectedAction,
  blocked,
  unavailableReason,
  reducedMotion,
  decisionKey,
  obscured,
  question,
  onChoose,
  onConfirm,
  onDecline,
  onDismiss,
}: {
  state: PublicState;
  pending: TrayPending;
  seat: Seat;
  title: string;
  description: string;
  countdown: number;
  actions: readonly Action[];
  selectedAction: Action | undefined;
  blocked: boolean;
  unavailableReason: string;
  reducedMotion: boolean;
  decisionKey: string;
  /** A menu took over: it keeps the focus when this tray closes. */
  obscured: RefObject<boolean>;
  /** What the room asks you meanwhile. */
  question: ReactNode;
  onChoose: (action: Action) => void;
  onConfirm: () => void;
  onDecline: (action: Action) => void;
  onDismiss: () => void;
}) {
  const { t } = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const previousFocus = useRef<Element | null>(null);
  // Before the dialog opens: it moves the focus itself.
  useLayoutEffect(() => {
    previousFocus.current = document.activeElement;
  }, []);
  const leaving = useModal(dialog);
  useLayoutEffect(() => {
    if (!leaving) {
      heading.current?.focus();
      return;
    }
    const previous = previousFocus.current;
    if (
      !obscured.current &&
      previous instanceof HTMLElement &&
      previous.isConnected
    )
      previous.focus();
  }, [leaving, obscured]);
  const waited = useLasting(blocked);
  const player = state.players.find((each) => each.seat === seat);
  const decline = actions.find((action) => action.type === "Decline");
  const shortfall = buildShortfall(state);
  const tile = "tile" in pending ? pending.tile : null;
  const marker = useBoardFocus(
    dialog,
    [tile ?? player?.position ?? 0],
    !leaving,
  );
  const property = tile === null ? undefined : getProperty(state, tile);
  const owner =
    property?.owner != null
      ? state.players.find((each) => each.seat === property.owner)
      : undefined;
  const resort =
    tile !== null && getBoard(state.config)[tile].kind === "resort";
  const construction = pending.kind === "buy" || pending.kind === "build";
  const cap = ruleCap(state, pending, seat);
  const steps = levelSteps(
    state,
    pending,
    seat,
    actions.filter(
      (action): action is ConstructionAction =>
        action.type === "Buy" || action.type === "Build",
    ),
  );
  const cards = actions.filter((action) => action.type === "UseRentCard");
  const count =
    pending.kind === "island"
      ? ISLAND_WAYS.length
      : steps.length || cards.length;
  const level =
    selectedAction && "level" in selectedAction
      ? selectedAction.level
      : (shortfall?.level ?? property?.level ?? 0);
  const cost = !selectedAction
    ? 0
    : pending.kind === "rent-card"
      ? rentCardPayment(
          pending.amount,
          selectedAction.type === "UseRentCard" ? selectedAction.card : null,
        )
      : actionCost(state, selectedAction);
  const spends =
    pending.kind === "rent-card" ||
    (selectedAction !== undefined &&
      ["Buy", "Build", "Buyout", "PayIsland"].includes(selectedAction.type));
  const effects =
    tile !== null && pending.kind !== "rent-card"
      ? rentEffects(state, tile, seat, level)
      : [];

  const lockedReason = (locked: BuildLevel) =>
    locked <= cap
      ? t("Pas assez d’argent", "Not enough cash")
      : locked === 4 && state.config.hotelPurchaseRule === "staged-hotels"
        ? t(
            "Hôtel : 3 maisons, un tour complet, puis revenir ici",
            "Hotel: three houses, one complete lap, then land here again",
          )
        : locked === 4
          ? t(
              "Hôtel après votre premier tour complet",
              "Hotel after your first complete lap",
            )
          : locked === 3
            ? t(
                "3 maisons après votre premier tour complet",
                "Three houses after your first complete lap",
              )
            : t("Pas encore disponible", "Not available yet");
  const islandReason = (action: Action) =>
    action.type !== "UseEscapeCard"
      ? t("Pas assez d’argent", "Not enough cash")
      : player?.heldCards.includes("Escape")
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

  // One line of accounts: what it is, how much, and which kind of line. The
  // price is not one of them: every answer carries its own.
  const ledger: [
    label: string,
    amount: string,
    name?: string,
    loss?: boolean,
  ][] = [];
  if (shortfall)
    ledger.push(
      [t("Coût des travaux", "Building cost"), money(shortfall.cost)],
      [t("Votre argent", "Your cash"), money(shortfall.cash)],
      [
        t("Il vous manque", "Short by"),
        money(shortfall.missing),
        "ledger-balance",
        true,
      ],
    );
  else {
    if (pending.kind === "rent-card")
      ledger.push([
        t("Loyer avant protection", "Rent before protection"),
        money(pending.amount),
      ]);
    if (!spends)
      ledger.push([t("Votre argent", "Your cash"), money(player?.cash ?? 0)]);
    if (tile !== null && pending.kind !== "rent-card")
      ledger.push([
        t("Nouveau loyer", "New rent"),
        money(previewPropertyRent(state, tile, seat, level)),
      ]);
    if (construction && tile !== null) {
      const price =
        property && lapShieldActive(state, property)
          ? null
          : buyoutPriceAt(state, tile, level);
      ledger.push([
        t("Rachat par un adversaire", "Opponent buyout"),
        price === null ? t("Protégé", "Protected") : money(price),
      ]);
    }
    if (spends && player)
      ledger.push([
        t("Argent restant", "Cash remaining"),
        money(player.cash - cost),
        "ledger-balance",
        player.cash < cost,
      ]);
  }

  /** One way out, drawn on a card like the building levels. */
  function choiceCard(action: Action, art: ReactNode, index: number) {
    const legal = actions.some((each) => actionKey(each) === actionKey(action));
    const chosen =
      legal &&
      selectedAction !== undefined &&
      actionKey(selectedAction) === actionKey(action);
    return (
      <ActionButton
        type="button"
        key={actionKey(action)}
        className="choice-card"
        style={{ "--index": index } as CSSProperties}
        data-locked={!legal}
        aria-pressed={legal ? chosen : undefined}
        disabled={!legal}
        disabledReason={islandReason(action)}
        waiting={blocked}
        waitingReason={unavailableReason}
        onClick={() => onChoose(action)}
      >
        <span className="choice-art bay" data-side="left">
          {art}
        </span>
        <span className="choice-label">
          <PriceLabel text={actionLabel(action, state)} />
        </span>
        <CardMark locked={!legal} chosen={chosen} />
      </ActionButton>
    );
  }

  const headline = (text: string) => (
    <h2 ref={heading} tabIndex={-1} id="decision-heading">
      {text}
    </h2>
  );
  // On the page itself: a leaving tray is no longer in the top layer, and must
  // not be measured from the piece that opened it.
  return createPortal(
    <dialog
      ref={dialog}
      className="decision-panel decision-popup"
      data-kind={pending.kind}
      data-decision={decisionKey}
      data-own="true"
      data-busy={blocked}
      data-layout={count === 0 ? "plain" : count > 3 ? "hand" : "wide"}
      aria-labelledby="decision-heading"
      aria-describedby={description ? "decision-description" : undefined}
      aria-busy={blocked}
      onKeyDown={(event) => {
        if (event.key === "Escape") event.stopPropagation();
      }}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onDismiss();
      }}
    >
      <i
        className="tray-scrim"
        aria-hidden="true"
        style={
          marker
            ? ({
                "--spot-x": `${marker.x}px`,
                "--spot-y": `${marker.y}px`,
              } as CSSProperties)
            : undefined
        }
      />
      {marker && tile !== null && (
        <span
          className="lot-marker"
          style={{ left: marker.x, top: marker.y }}
          aria-hidden="true"
        >
          <b className="pointed" data-point="down">
            {tileName(tile, state.config)}
          </b>
        </span>
      )}
      <motion.div
        className="decision-popup-inner"
        {...TRAY_MOTION}
        initial={reducedMotion ? false : TRAY_MOTION.initial}
      >
        <div className="tray-piece decision-sheet">
          <div className="tray-head decision-head">
            <div
              className="tray-ribbon decision-popup-ribbon"
              data-tone={shortfall ? "loss" : undefined}
            >
              {pending.kind === "island" ? (
                headline(title)
              ) : (
                <span>{title}</span>
              )}
            </div>
            {question}
          </div>
          <div className="decision-corner">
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
          <div className="decision-art" key={`${tile}:${level}`}>
            {tile === null ? (
              <SpaceArt kind="island" className="decision-island-art" />
            ) : (
              <CityIllustration
                tile={tile}
                boardRule={boardRule(state.config)}
                level={level}
                color={
                  PLAYER_COLORS[construction ? seat : (owner?.seat ?? seat)]
                }
              />
            )}
          </div>
          <div className="decision-names">
            {tile !== null && headline(tileName(tile, state.config))}
            {tile !== null && (
              <span className="decision-preview-name">
                {shortfall
                  ? t(
                      `Prochain niveau : ${levelName(shortfall.level)}`,
                      `Next level: ${levelName(shortfall.level)}`,
                    )
                  : resort
                    ? t("Plage", "Beach")
                    : levelName(level)}
              </span>
            )}
            {owner && !construction && pending.kind !== "buyout" && (
              <span className="decision-owner">
                <span
                  className="player-dot"
                  style={{ color: PLAYER_COLORS[owner.seat] }}
                  aria-hidden="true"
                />
                {t(`À ${owner.name}`, `Owned by ${owner.name}`)}
              </span>
            )}
            <RentEffects effects={effects} />
            {description && (
              <p
                id="decision-description"
                // The accounts beside it already show these figures.
                className={shortfall ? "decision-shortfall sr-only" : undefined}
              >
                {description}
              </p>
            )}
          </div>
          {/* Whose city it is, and whose it becomes. */}
          {pending.kind === "buyout" && owner && (
            <span className="decision-transfer">
              <PlayerAvatar seat={owner.seat} />
              <Icon name="arrow" size={24} />
              <PlayerAvatar seat={seat} />
              <span className="sr-only">
                {t(`À ${owner.name}`, `Owned by ${owner.name}`)}
              </span>
            </span>
          )}
          <dl className="decision-ledger">
            {ledger.map(([label, amount, name, loss]) => (
              <div key={label} className={name} data-negative={loss}>
                <dt>{label}</dt>
                <dd>{amount}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="tray decision-hand">
          {(steps.length > 0 ||
            cards.length > 0 ||
            pending.kind === "island") && (
            <div className="decision-actions">
              {steps.length > 0 ? (
                <fieldset
                  className="decision-construction-steps"
                  aria-label={t(
                    "Choisir une construction",
                    "Choose a building level",
                  )}
                >
                  {steps.map(({ action, legal }, index) => {
                    const rent =
                      tile === null
                        ? 0
                        : previewPropertyRent(state, tile, seat, action.level);
                    const chosen =
                      legal &&
                      selectedAction !== undefined &&
                      actionKey(selectedAction) === actionKey(action);
                    return (
                      <ActionButton
                        type="button"
                        className="choice-card construction-choice"
                        key={actionKey(action)}
                        style={{ "--index": index } as CSSProperties}
                        data-level={action.level}
                        data-locked={!legal}
                        aria-pressed={legal ? chosen : undefined}
                        aria-label={
                          legal
                            ? t(
                                `${actionLabel(action, state)} · loyer futur ${money(rent)}`,
                                `${actionLabel(action, state)} · future rent ${money(rent)}`,
                              )
                            : `${levelName(action.level)} · ${lockedReason(action.level)}`
                        }
                        disabled={!legal}
                        disabledReason={lockedReason(action.level)}
                        waiting={blocked}
                        waitingReason={unavailableReason}
                        onClick={() => onChoose(action)}
                      >
                        <span
                          className="choice-art bay"
                          data-side={steps.length > 3 ? "top" : "left"}
                        >
                          {tile !== null && (
                            <CityIllustration
                              tile={tile}
                              boardRule={boardRule(state.config)}
                              level={action.level}
                              color={PLAYER_COLORS[seat]}
                            />
                          )}
                        </span>
                        <span className="construction-name">
                          {levelName(action.level)}
                        </span>
                        <b className="price-tag">
                          {money(actionCost(state, action))}
                        </b>
                        <span className="construction-rent">
                          {t("Loyer", "Rent")} <b>{money(rent)}</b>
                        </span>
                        <CardMark locked={!legal} chosen={chosen} />
                      </ActionButton>
                    );
                  })}
                </fieldset>
              ) : (
                <fieldset
                  className="decision-other-choices"
                  aria-label={
                    pending.kind === "island"
                      ? t(
                          "Choisir comment quitter l’île",
                          "Choose how to leave the Island",
                        )
                      : t("Choisir une action", "Choose an action")
                  }
                >
                  {pending.kind === "island"
                    ? ISLAND_WAYS.map(({ action, art }, index) =>
                        choiceCard(action, <SpaceArt kind={art} />, index),
                      )
                    : cards.map((action, index) =>
                        choiceCard(
                          action,
                          <CardArt
                            className="choice-luck"
                            card={action.card}
                          />,
                          index,
                        ),
                      )}
                </fieldset>
              )}
            </div>
          )}
          {/* The same bar in every tray: the refusal on the left, the answer
              filling the rest, so neither ever changes place. */}
          <div className="decision-confirmation">
            {decline && !shortfall && (
              <ActionButton
                type="button"
                className="button quiet decision-decline"
                waiting={blocked}
                waitingReason={unavailableReason}
                onClick={() => onDecline(decline)}
              >
                <PriceLabel text={actionLabel(decline, state)} />
              </ActionButton>
            )}
            <ActionButton
              type="button"
              className="button primary decision-confirm"
              // Passing is the only answer left: the main one, but no prize.
              data-refusal={selectedAction?.type === "Decline" || undefined}
              disabled={!selectedAction}
              disabledReason={unavailableReason}
              waiting={blocked}
              waitingReason={unavailableReason}
              onClick={onConfirm}
            >
              {waited ? (
                <>
                  <span className="spinner" />
                  {t("Veuillez patienter…", "Please wait…")}
                </>
              ) : selectedAction ? (
                <PriceLabel text={confirmLabel(selectedAction, state)} />
              ) : (
                t("Choisir une option", "Choose an option")
              )}
            </ActionButton>
          </div>
        </div>
      </motion.div>
    </dialog>,
    document.body,
  );
}

/** Pinned to a card's corner: taken, or out of reach for now. */
function CardMark({ locked, chosen }: { locked: boolean; chosen: boolean }) {
  if (!locked && !chosen) return null;
  return (
    <span className="choice-mark" aria-hidden="true">
      <Icon name={locked ? "lock" : "check"} size={20} />
    </span>
  );
}
