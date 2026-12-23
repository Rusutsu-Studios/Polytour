import { motion } from "motion/react";
import {
  type Action,
  getProperty,
  type PublicState,
  propertyRefund,
  type Seat,
} from "../../shared/engine/index.js";
import { useDirector } from "../director/director.js";
import { useLocale } from "../i18n.js";
import ActionButton from "./ActionButton.js";
import { levelName, money, PLAYER_COLORS, tileName } from "./board-display.js";
import { confirmLabel, settledSale } from "./decision-copy.js";
import Icon from "./Icon.js";
import { DecisionTimer, Figures, PlacePicture } from "./PlaceSheet.js";
import type { SheetSide } from "./sheet-dock.js";

/**
 * A debt to settle: every property for sale wears its price on the board, the
 * sheet in the corner keeps the ledger. Once the debt is covered the seller may
 * go on, and says when it ends.
 */
export default function SaleSheet({
  state,
  seat,
  named,
  actions,
  selected,
  countdown,
  side,
  blocked,
  unavailableReason,
  act,
}: {
  state: PublicState;
  seat: Seat;
  named: (text: string) => string;
  actions: readonly Action[];
  selected: number | null;
  countdown: number;
  side: SheetSide;
  blocked: boolean;
  unavailableReason: string;
  act: (action: Action) => void;
}) {
  const { t } = useLocale();
  const { reducedMotion } = useDirector();
  const settled = settledSale(state);
  const cash = state.players.find((player) => player.seat === seat)?.cash ?? 0;
  const decline = actions.find((action) => action.type === "Decline");
  const sale = actions.find(
    (action): action is Extract<Action, { type: "Sell" }> =>
      action.type === "Sell" && action.tile === selected,
  );
  const refund = sale ? propertyRefund(state, sale.tile) : 0;
  const after = cash + refund;
  return (
    <motion.section
      className="corner-sheet surface decision-panel decision-sale"
      data-kind="sell"
      data-side={side}
      data-own="true"
      data-busy={blocked}
      aria-labelledby="decision-heading"
      aria-describedby="sale-instruction"
      aria-busy={blocked}
      initial={reducedMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reducedMotion ? 0 : 0.24, ease: "easeOut" }}
    >
      <header className="corner-header">
        <h2 id="decision-heading">
          {named(
            settled
              ? t("Vendre encore ?", "Sell more?")
              : t("Vendre une ville", "Sell a city"),
          )}
        </h2>
        <DecisionTimer seconds={countdown} />
      </header>
      <div className="corner-body">
        <Figures
          className="sale-ledger"
          items={[
            settled
              ? { label: t("Argent", "Cash"), value: money(cash) }
              : {
                  label: t("Dette", "Debt"),
                  value: money(Math.max(0, -cash)),
                  tone: "loss",
                },
            ...(sale
              ? [
                  {
                    label:
                      after < 0
                        ? t("Dette après vente", "Debt after sale")
                        : t("Argent après vente", "Cash after sale"),
                    value: money(Math.abs(after)),
                    tone: after < 0 ? ("loss" as const) : ("gain" as const),
                  },
                ]
              : []),
          ]}
        />
        <div
          id="sale-instruction"
          className="corner-place sale-selection"
          role="status"
          aria-live="polite"
        >
          <span className="corner-picture" data-empty={!sale}>
            {sale ? (
              <PlacePicture
                close
                state={state}
                tile={sale.tile}
                color={PLAYER_COLORS[seat]}
              />
            ) : (
              <Icon name="pin" size={22} />
            )}
          </span>
          <span className="corner-choice">
            <strong>
              {sale
                ? tileName(sale.tile, state.config)
                : t("Choisissez une ville", "Choose a city")}
            </strong>
            <span className="corner-detail">
              {sale
                ? levelName(getProperty(state, sale.tile)?.level ?? 0)
                : t(
                    "Cliquez un prix sur le plateau",
                    "Click a price on the board",
                  )}
            </span>
          </span>
          {sale && <b className="corner-gain">+{money(refund)}</b>}
        </div>
        {settled && (
          <p className="corner-hint">
            {t(
              "Dette réglée. Vendez autant de propriétés que vous voulez, puis terminez.",
              "Debt settled. Sell as many properties as you like, then finish.",
            )}
          </p>
        )}
      </div>
      <footer className="corner-footer corner-footer--row">
        {decline && (
          <ActionButton
            type="button"
            className="button secondary"
            disabled={blocked}
            disabledReason={unavailableReason}
            onClick={() => act(decline)}
          >
            {t("Terminer les ventes", "Finish selling")}
          </ActionButton>
        )}
        <ActionButton
          type="button"
          className="button primary sale-confirm"
          disabled={blocked || !sale}
          disabledReason={blocked ? undefined : unavailableReason}
          onClick={() => sale && act(sale)}
        >
          {blocked ? (
            <>
              <span className="spinner" aria-hidden="true" />
              {t("Veuillez patienter…", "Please wait…")}
            </>
          ) : sale ? (
            confirmLabel(sale, state)
          ) : (
            t("Vendre", "Sell")
          )}
        </ActionButton>
      </footer>
    </motion.section>
  );
}
