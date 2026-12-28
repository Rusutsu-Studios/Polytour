import { motion } from "motion/react";
import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { getBoard } from "../../shared/board/index.js";
import type { BuildLevel } from "../../shared/board/types.js";
import {
  type Action,
  actionCost,
  boardRule,
  getProperty,
  type PublicState,
  previewPropertyRent,
  type Seat,
} from "../../shared/engine/index.js";
import { en, useLocale } from "../i18n.js";
import { usePhoneScreen } from "../phone-screen.js";
import ActionButton from "./ActionButton.js";
import { levelName, money, PLAYER_COLORS, tileName } from "./board-display.js";
import CardArt from "./CardArt.js";
import CityIllustration from "./CityIllustration.js";
import DecisionTimer from "./DecisionTimer.js";
import { actionKey, actionLabel, confirmLabel } from "./decision-copy.js";
import {
  decisionLedger,
  ISLAND_WAYS,
  levelSteps,
  lockedIslandReason,
  lockedLevelReason,
  ruleCap,
  type TrayPending,
} from "./decision-options.js";
import { buildShortfall } from "./decision-shortfall.js";
import Icon from "./Icon.js";
import PlayerAvatar from "./PlayerAvatar.js";
import PriceLabel from "./PriceLabel.js";
import RentEffects from "./RentEffects.js";
import { rentEffects } from "./rent-effects.js";
import SpaceArt from "./SpaceArt.js";
import { TRAY_MOTION } from "./tray-motion.js";
import { useBoardFocus } from "./useBoardFocus.js";
import { useLasting } from "./useLasting.js";
import { useModal } from "./useLeaving.js";
import "./Tray.css";
import "./DecisionTray.css";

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
  // Cards stand side by side on a phone, however few they are.
  const phone = usePhoneScreen();
  // A phone keeps its tools over the tray, and they answer: from there one goes
  // to the pause, the room or the controller while a decision waits.
  const [shell] = useState(() =>
    phone ? document.querySelector(".game-shell") : null,
  );
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const previousFocus = useRef<Element | null>(null);
  // Before the dialog opens: it moves the focus itself.
  useLayoutEffect(() => {
    previousFocus.current = document.activeElement;
  }, []);
  const leaving = useModal(dialog, true, shell === null);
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
  const steps = levelSteps(state, pending, seat, actions);
  const cards = actions.filter((action) => action.type === "UseRentCard");
  const count =
    pending.kind === "island"
      ? ISLAND_WAYS.length
      : steps.length || cards.length;
  const level =
    selectedAction && "level" in selectedAction
      ? selectedAction.level
      : (shortfall?.level ?? property?.level ?? 0);
  const effects =
    tile !== null && pending.kind !== "rent-card"
      ? rentEffects(state, tile, seat, level)
      : [];

  const lockedReason = (locked: BuildLevel) =>
    lockedLevelReason(state, locked, cap);
  const ledger = decisionLedger(state, pending, seat, selectedAction, level);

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
        disabledReason={lockedIslandReason(state, seat, action)}
        waiting={blocked}
        waitingReason={unavailableReason}
        onClick={() => onChoose(action)}
      >
        <span className="choice-art bay" data-side={phone ? "top" : "left"}>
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
      data-layout={count === 0 ? "plain" : count > 3 || phone ? "hand" : "wide"}
      aria-labelledby="decision-heading"
      aria-describedby={description ? "decision-description" : undefined}
      aria-busy={blocked}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        // Only a modal hears of it by itself, through its cancel event.
        if (shell) onDismiss();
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
                      en`Next level: ${levelName(shortfall.level)}`,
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
                {t(`À ${owner.name}`, en`Owned by ${owner.name}`)}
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
                {t(`À ${owner.name}`, en`Owned by ${owner.name}`)}
              </span>
            </span>
          )}
          <dl className="decision-ledger">
            {ledger.map(({ label, amount, balance, loss }) => (
              <div
                key={label}
                className={balance && "ledger-balance"}
                data-negative={loss}
              >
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
                                en`${actionLabel(action, state)} · future rent ${money(rent)}`,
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
                          data-side={steps.length > 3 || phone ? "top" : "left"}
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
    shell ?? document.body,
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
