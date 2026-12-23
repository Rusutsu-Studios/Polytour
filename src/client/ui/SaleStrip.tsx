import { motion } from "motion/react";
import { type CSSProperties, useRef } from "react";
import { getBoard } from "../../shared/board/index.js";
import {
  type Action,
  getProperty,
  legalActions,
  type PublicState,
  propertyRefund,
  type Seat,
} from "../../shared/engine/index.js";
import { useLocale } from "../i18n.js";
import ActionButton from "./ActionButton.js";
import {
  levelName,
  money,
  PLAYER_COLORS,
  tileColor,
  tileName,
} from "./board-display.js";
import CityIllustration from "./CityIllustration.js";
import DecisionTimer from "./DecisionTimer.js";
import { confirmLabel } from "./decision-copy.js";
import Icon from "./Icon.js";
import PriceLabel from "./PriceLabel.js";
import { TRAY_MOTION } from "./tray-motion.js";
import { useBoardFocus } from "./useBoardFocus.js";
import { useLasting } from "./useLasting.js";
import { useLeaving } from "./useLeaving.js";
import "./Tray.css";
import "./DecisionStrip.css";

/**
 * A forced sale: prices hang on the board, the strip keeps the accounts. Once
 * the debt is covered it stays open, and the seller decides when to stop.
 */
export default function SaleStrip({
  state,
  seat,
  named,
  settled,
  countdown,
  decline,
  selected,
  blocked,
  unavailableReason,
  reducedMotion,
  onConfirm,
  act,
}: {
  state: PublicState;
  seat: Seat;
  named: (text: string) => string;
  settled: boolean;
  countdown: number;
  decline: Action | undefined;
  selected: Action | undefined;
  blocked: boolean;
  unavailableReason: string;
  reducedMotion: boolean;
  onConfirm: () => void;
  act: (action: Action) => void;
}) {
  const { t } = useLocale();
  const strip = useRef<HTMLElement>(null);
  const leaving = useLeaving(strip);
  const waited = useLasting(blocked);
  useBoardFocus(
    strip,
    legalActions(state, seat).flatMap((action) =>
      action.type === "Sell" ? [action.tile] : [],
    ),
    !leaving,
  );
  const cash = state.players.find((player) => player.seat === seat)?.cash ?? 0;
  const tile = selected?.type === "Sell" ? selected.tile : null;
  const property = tile === null ? undefined : getProperty(state, tile);
  const refund = tile === null ? null : propertyRefund(state, tile);
  const after = refund === null ? null : cash + refund;
  const covered =
    cash >= 0 ? 100 : Math.min(100, Math.round(((refund ?? 0) / -cash) * 100));
  return (
    <motion.section
      ref={strip}
      className="decision-panel decision-strip decision-sale tray"
      data-kind="sell"
      data-own="true"
      data-busy={blocked}
      data-settled={settled}
      aria-labelledby="decision-heading"
      aria-describedby="sale-instruction"
      aria-busy={blocked}
      {...TRAY_MOTION}
      initial={reducedMotion ? false : TRAY_MOTION.initial}
    >
      <div
        className="tray-ribbon strip-ribbon"
        data-tone={settled ? "gain" : "loss"}
      >
        <h2 id="decision-heading" tabIndex={-1}>
          {named(
            settled
              ? t("Vendre encore ?", "Sell more?")
              : t("Vendre une ville", "Sell a city"),
          )}
        </h2>
      </div>
      <DecisionTimer seconds={countdown} />
      <div className="tray-piece strip-piece">
        <span
          className="strip-art"
          key={tile ?? "none"}
          data-empty={tile === null}
          aria-hidden="true"
        >
          {tile === null ? (
            <Icon name="sell" size={62} />
          ) : (
            <CityIllustration
              level={property?.level ?? 0}
              color={PLAYER_COLORS[seat]}
              accent={tileColor(tile, state.config)}
              resort={getBoard(state.config)[tile].kind === "resort"}
              flag
            />
          )}
        </span>
        <div
          id="sale-instruction"
          className="sale-selection strip-name"
          role="status"
          aria-live="polite"
        >
          <strong>
            {tile === null
              ? t("Choisissez une ville", "Choose a city")
              : tileName(tile, state.config)}
          </strong>
          <span>
            {property
              ? levelName(property.level)
              : settled
                ? t("Dette réglée.", "Debt settled.")
                : t(
                    "Cliquez une ville en surbrillance",
                    "Click a highlighted city",
                  )}
          </span>
        </div>
        <div className="sale-accounts">
          <dl className="decision-ledger strip-ledger sale-ledger">
            <div
              className={settled ? "ledger-balance" : undefined}
              data-debt={!settled || undefined}
            >
              <dt>{settled ? t("Argent", "Cash") : t("Dette", "Debt")}</dt>
              <dd>{money(settled ? cash : Math.max(0, -cash))}</dd>
            </div>
            {after !== null && (
              <div className="ledger-balance" data-negative={after < 0}>
                <dt>
                  {after < 0
                    ? t("Dette après vente", "Debt after sale")
                    : t("Argent après vente", "Cash after sale")}
                </dt>
                <dd>{money(Math.abs(after))}</dd>
              </div>
            )}
          </dl>
          {!settled && (
            <span
              className="sale-gauge"
              style={{ "--covered": `${covered}%` } as CSSProperties}
              aria-hidden="true"
            />
          )}
        </div>
      </div>
      <div className="strip-side">
        {decline && (
          <ActionButton
            type="button"
            className="button quiet"
            waiting={blocked}
            waitingReason={unavailableReason}
            onClick={() => act(decline)}
          >
            {t("Terminer les ventes", "Finish selling")}
          </ActionButton>
        )}
      </div>
      <ActionButton
        type="button"
        className="button primary strip-confirm sale-confirm"
        disabled={!selected}
        disabledReason={unavailableReason}
        waiting={blocked}
        waitingReason={unavailableReason}
        onClick={onConfirm}
      >
        {waited ? (
          t("Veuillez patienter…", "Please wait…")
        ) : selected ? (
          <PriceLabel text={confirmLabel(selected, state)} />
        ) : (
          t("Vendre", "Sell")
        )}
      </ActionButton>
    </motion.section>
  );
}
