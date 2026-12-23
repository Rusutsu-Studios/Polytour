import { AnimatePresence, motion } from "motion/react";
import { type CSSProperties, useEffect, useState } from "react";
import type { PlayerState, Seat } from "../../shared/engine/index.js";
import { director, useDirector } from "../director/director.js";
import { useLocale } from "../i18n.js";
import { money, PLAYER_COLORS } from "./board-display.js";
import PawnPortrait from "./PawnPortrait.js";
import { ShowTitle } from "./Show.js";
import { LEAVE_MS } from "./useLeaving.js";
import "./RuinBanner.css";

const VISIBLE_MS = 2800;

type Ruin = {
  seat: Seat;
  name: string;
  /** What they could not pay, and to whom; null is the bank. */
  debt: number;
  creditor: string | null;
};

const nameOf = (players: readonly PlayerState[], seat: Seat | null) =>
  players.find((player) => player.seat === seat)?.name ?? null;

/**
 * A player leaves the match: a red board drops from behind the scoreboard while
 * play goes on under it. It never holds the Director queue. The last bankruptcy
 * ends the match, and the podium tells that one.
 */
export default function RuinBanner() {
  const { t } = useLocale();
  const { reducedMotion } = useDirector();
  const [ruin, setRuin] = useState<Ruin | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const clear = () => {
      clearTimeout(timer);
      setRuin(null);
    };
    return director.registerPresenter({
      animate(event, { next }) {
        if (
          event.type === "PlayerBankrupt" &&
          next.players.filter((player) => !player.bankrupt).length > 1
        ) {
          clearTimeout(timer);
          setRuin({
            seat: event.seat,
            name: nameOf(next.players, event.seat) ?? "",
            debt: event.writtenOff,
            creditor: nameOf(next.players, event.creditor),
          });
          timer = setTimeout(clear, VISIBLE_MS);
        }
        return Promise.resolve();
      },
      cancel: clear,
      snap: clear,
    });
  }, []);
  return (
    <AnimatePresence>
      {ruin && (
        <motion.aside
          key={ruin.seat}
          role="status"
          className="show ruin-banner"
          data-tone="bad"
          style={
            { "--player-color": PLAYER_COLORS[ruin.seat] } as CSSProperties
          }
          initial={reducedMotion ? false : { y: "-130%" }}
          animate={{ y: 0 }}
          exit={{
            y: reducedMotion ? 0 : "-130%",
            transition: {
              duration: reducedMotion ? 0 : LEAVE_MS / 1000,
              ease: [0.5, 0, 0.9, 0.5],
            },
          }}
          transition={{ type: "spring", stiffness: 380, damping: 24 }}
        >
          <div className="ruin-board" aria-hidden="true">
            <i className="show-rays" />
          </div>
          <PawnPortrait seat={ruin.seat} mood="dizzy" />
          <div className="ruin-copy">
            <ShowTitle
              id="ruin-title"
              delay={0.16}
              reducedMotion={reducedMotion}
            >
              {t("Faillite !", "Bankrupt!")}
            </ShowTitle>
            <p>
              <strong>{ruin.name}</strong>{" "}
              {ruin.debt > 0 &&
                (ruin.creditor === null
                  ? t(
                      `ne peut pas payer ${money(ruin.debt)} à la banque.`,
                      `cannot pay the bank ${money(ruin.debt)}.`,
                    )
                  : t(
                      `ne peut pas payer ${money(ruin.debt)} à ${ruin.creditor}.`,
                      `cannot pay ${ruin.creditor} ${money(ruin.debt)}.`,
                    ))}
            </p>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
