import { AnimatePresence, motion } from "motion/react";
import { type CSSProperties, useEffect, useState } from "react";
import type { Seat } from "../../shared/engine/index.js";
import { director, useDirector } from "../director/director.js";
import { useLocale } from "../i18n.js";
import { PLAYER_COLORS } from "./board-display.js";
import PawnPortrait from "./PawnPortrait.js";
import { ShowTitle } from "./Show.js";
import "./RuinBanner.css";

const VISIBLE_MS = 2800;

/**
 * A player leaves the match: a banner crosses the sky while play goes on under
 * it. It never holds the Director queue. The last bankruptcy ends the match,
 * and the podium tells that one.
 */
export default function RuinBanner() {
  const { t } = useLocale();
  const { reducedMotion } = useDirector();
  const [ruined, setRuined] = useState<{ seat: Seat; name: string } | null>(
    null,
  );
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const clear = () => {
      clearTimeout(timer);
      setRuined(null);
    };
    return director.registerPresenter({
      animate(event, { next }) {
        if (
          event.type === "PlayerBankrupt" &&
          next.players.filter((player) => !player.bankrupt).length > 1
        ) {
          clearTimeout(timer);
          setRuined({
            seat: event.seat,
            name:
              next.players.find((player) => player.seat === event.seat)?.name ??
              "",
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
      {ruined && (
        <motion.aside
          key={ruined.seat}
          role="status"
          className="show ruin-banner"
          data-tone="bad"
          initial={reducedMotion ? false : { x: "-100%" }}
          animate={{ x: 0 }}
          exit={reducedMotion ? { opacity: 0 } : { x: "100%" }}
          transition={{
            duration: reducedMotion ? 0 : 0.28,
            ease: [0.2, 0.8, 0.3, 1],
          }}
        >
          <div className="show-band" aria-hidden="true">
            <i className="show-rays" />
          </div>
          <div
            className="ruin-banner-copy"
            style={
              { "--player-color": PLAYER_COLORS[ruined.seat] } as CSSProperties
            }
          >
            <PawnPortrait seat={ruined.seat} mood="dizzy" />
            <ShowTitle id="ruin-title" reducedMotion={reducedMotion}>
              {t("Faillite !", "Bankrupt!")}
            </ShowTitle>
            <strong>{ruined.name}</strong>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
