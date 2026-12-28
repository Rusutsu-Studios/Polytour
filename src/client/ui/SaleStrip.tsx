import { motion } from "motion/react";
import { type CSSProperties, type ReactNode, useRef } from "react";
import {
  type Action,
  boardRule,
  getProperty,
  legalActions,
  type PublicState,
  type Seat,
} from "../../shared/engine/index.js";
import { en, useLocale } from "../i18n.js";
import { touchWords } from "../phone-screen.js";
import ActionButton from "./ActionButton.js";
import { levelName, money, PLAYER_COLORS, tileName } from "./board-display.js";
import { cardSubject } from "./CardArt.js";
import CityIllustration from "./CityIllustration.js";
import DecisionTimer from "./DecisionTimer.js";
import { confirmLabel } from "./decision-copy.js";
import PriceLabel from "./PriceLabel.js";
import {
  type SaleAction,
  saleRefund,
  sellsTogether,
} from "./sale-selection.js";
import { TRAY_MOTION } from "./tray-motion.js";
import { useBoardFocus } from "./useBoardFocus.js";
import { useLasting } from "./useLasting.js";
import { useLeaving } from "./useLeaving.js";
import "./Tray.css";
import "./DecisionStrip.css";

/**
 * A forced sale: prices hang on the board, the strip keeps the accounts. Once
 * the debt is covered it stays open: playing on becomes the main answer, and
 * selling more the small one beside it, offered only for a chosen city.
 */
export default function SaleStrip({
  state,
  seat,
  named,
  settled,
  countdown,
  decline,
  tiles,
  selected,
  blocked,
  unavailableReason,
  reducedMotion,
  question,
  onConfirm,
  act,
}: {
  state: PublicState;
  seat: Seat;
  named: (text: string) => string;
  settled: boolean;
  countdown: number;
  decline: Action | undefined;
  /** What is chosen so far, in the order of the clicks. */
  tiles: readonly number[];
  selected: SaleAction | undefined;
  blocked: boolean;
  unavailableReason: string;
  reducedMotion: boolean;
  /** What the room asks you meanwhile. */
  question: ReactNode;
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
  const tile = tiles.at(-1) ?? null;
  const several = tiles.length > 1;
  const property = tile === null ? undefined : getProperty(state, tile);
  const refund = tile === null ? null : saleRefund(state, tiles);
  const after = refund === null ? null : cash + refund;
  const covered =
    cash >= 0 ? 100 : Math.min(100, Math.round(((refund ?? 0) / -cash) * 100));
  const sell = (look: string) => (
    <ActionButton
      type="button"
      className={`button ${look} sale-confirm`}
      disabled={!selected}
      disabledReason={unavailableReason}
      waiting={blocked}
      waitingReason={unavailableReason}
      onClick={onConfirm}
    >
      {waited && !settled ? (
        t("Veuillez patienter…", "Please wait…")
      ) : selected ? (
        <PriceLabel text={confirmLabel(selected, state)} />
      ) : (
        t("Vendre", "Sell")
      )}
    </ActionButton>
  );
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
      <div className="tray-head strip-head">
        <div
          className="tray-ribbon strip-ribbon"
          data-tone={settled ? "gain" : "loss"}
        >
          <h2 id="decision-heading" tabIndex={-1}>
            {named(
              settled
                ? t("Dette réglée !", "Debt settled!")
                : t("Vendre une ville", "Sell a city"),
            )}
          </h2>
        </div>
        {question}
      </div>
      <DecisionTimer seconds={countdown} />
      <div className="tray-piece strip-piece">
        <span
          className="strip-art"
          key={tile ?? "none"}
          data-empty={tile === null}
          data-several={several}
          aria-hidden="true"
        >
          {tile === null ? (
            <img src={cardSubject("Forced Sale")} alt="" draggable={false} />
          ) : (
            <CityIllustration
              tile={tile}
              boardRule={boardRule(state.config)}
              level={property?.level ?? 0}
              color={PLAYER_COLORS[seat]}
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
            {several
              ? t(`${tiles.length} propriétés`, en`${tiles.length} properties`)
              : tile === null
                ? settled
                  ? t("Plus besoin de vendre", "No need to sell more")
                  : t("Choisissez une ville", "Choose a city")
                : tileName(tile, state.config)}
          </strong>
          <span className={several ? "sale-names" : undefined}>
            {several
              ? tiles.map((each) => tileName(each, state.config)).join(", ")
              : property
                ? levelName(property.level)
                : settled
                  ? touchWords(
                      t(
                        "Pour vendre encore, cliquez une ville",
                        "To sell more, click a city",
                      ),
                    )
                  : touchWords(
                      sellsTogether(state)
                        ? t(
                            "Cliquez une ou plusieurs villes en surbrillance",
                            "Click one or more highlighted cities",
                          )
                        : t(
                            "Cliquez une ville en surbrillance",
                            "Click a highlighted city",
                          ),
                    )}
          </span>
        </div>
        <div className="sale-accounts">
          <dl className="decision-ledger strip-ledger sale-ledger">
            {/* The seller's own set already shows what they have now. */}
            {(!settled || after === null) && (
              <div
                className={settled ? "ledger-balance" : undefined}
                data-debt={!settled || undefined}
              >
                <dt>{settled ? t("Argent", "Cash") : t("Dette", "Debt")}</dt>
                <dd>{money(settled ? cash : Math.max(0, -cash))}</dd>
              </div>
            )}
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
      <div className="strip-side">{settled && selected && sell("quiet")}</div>
      {decline ? (
        <ActionButton
          type="button"
          className="button primary strip-confirm"
          waiting={blocked}
          waitingReason={unavailableReason}
          onClick={() => act(decline)}
        >
          {waited
            ? t("Veuillez patienter…", "Please wait…")
            : t("Continuer la partie", "Keep playing")}
        </ActionButton>
      ) : (
        sell("primary strip-confirm")
      )}
    </motion.section>
  );
}
