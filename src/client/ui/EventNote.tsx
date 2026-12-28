import { motion } from "motion/react";
import { type CSSProperties, type ReactNode, useEffect, useRef } from "react";
import { ECONOMY } from "../../shared/board/index.js";
import type { Seat } from "../../shared/engine/index.js";
import { useDirector } from "../director/director.js";
import { useLocale } from "../i18n.js";
import { usePhoneScreen } from "../phone-screen.js";
import Icon from "./Icon.js";
import { seatCorner } from "./PlayerHud.js";
import { ShowClock, type ShowTone } from "./Show.js";
import { onSkipKey } from "./skip-key.js";
import { useLeaving } from "./useLeaving.js";
import "./EventNote.css";

/**
 * Windows with too little sky beside the board for a band: the board fills the
 * less wide ones, and in a small one a band reaches a side corner all the same.
 */
const NARROW_SKY = "(max-aspect-ratio: 2/1), (max-width: 1529px)";

/**
 * News that changes little, told beside a medallion: the big band in small. The
 * board stays in sight and nothing takes the focus. It lasts as long as the
 * band would, and Escape or its button passes on. Where the sky beside the
 * board is short, it is a narrow ticket, which covers no space and no money. It
 * always hangs from the inner set of its corner: a player who sits behind
 * somebody changes places with them while it is read (EventNote.css).
 */
export default function EventNote({
  seat,
  tone,
  moment,
  title,
  art,
  readingMs,
  reducedMotion,
  onDone,
  children,
}: {
  seat: Seat;
  tone: ShowTone;
  moment: "tax" | "notice";
  /** Its identifier names the event, as on the big band. */
  title: ReactNode;
  art: ReactNode;
  readingMs: number;
  reducedMotion: boolean;
  onDone: () => void;
  children?: ReactNode;
}) {
  const { t } = useLocale();
  const { viewState } = useDirector();
  const seats = viewState?.players.map((player) => player.seat) ?? [seat];
  const { corner, rank } = seatCorner(seat, seats);
  const shared = seats.some(
    (other) => other !== seat && seatCorner(other, seats).corner === corner,
  );
  const crowded = seats.length > ECONOMY.standardPlayers;
  const phone = usePhoneScreen();
  const note = useRef<HTMLElement>(null);
  const leaving = useLeaving(note);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);
  useEffect(() => {
    if (!leaving) return onSkipKey(() => done.current());
  }, [leaving]);
  return (
    <motion.section
      ref={note}
      className={phone ? "event-note" : "event-note pointed"}
      // The medallion it speaks about is above it at the top of the window.
      data-point={corner.startsWith("top") ? "up" : "down"}
      data-corner={corner}
      data-shape={
        !phone && (crowded || window.matchMedia(NARROW_SKY).matches)
          ? "ticket"
          : "band"
      }
      data-swap={(!phone && shared && rank === 0) || undefined}
      data-crowded={crowded || undefined}
      data-tone={tone}
      data-moment={moment}
      initial={reducedMotion ? false : { opacity: 0, scale: 0.4 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ type: "spring", stiffness: 460, damping: 26 }}
      style={
        {
          "--reading": `${readingMs}ms`,
          "--stack": shared ? 1 : 0,
        } as CSSProperties
      }
    >
      <div className="event-note-art" aria-hidden="true">
        {art}
      </div>
      <div className="event-note-copy">
        {title}
        {children}
        <button
          type="button"
          className="button primary event-note-skip"
          aria-label={t("Continuer", "Continue")}
          onClick={onDone}
        >
          <Icon name="arrow" size={20} />
          <ShowClock readingMs={readingMs} />
        </button>
      </div>
    </motion.section>
  );
}
