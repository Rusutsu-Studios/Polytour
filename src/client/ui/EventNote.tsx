import { motion } from "motion/react";
import { type CSSProperties, type ReactNode, useEffect, useRef } from "react";
import type { Seat } from "../../shared/engine/index.js";
import { useDirector } from "../director/director.js";
import { useLocale } from "../i18n.js";
import Icon from "./Icon.js";
import { seatCorner } from "./PlayerHud.js";
import { ShowClock, type ShowTone } from "./Show.js";
import { onSkipKey } from "./skip-key.js";
import { useLeaving } from "./useLeaving.js";
import "./EventNote.css";

/**
 * Somebody else's news, told beside their medallion: the big band in small. The
 * board stays in sight and nothing takes the focus. It lasts as long as the
 * band would, and Escape or its button passes on.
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
  moment: "card" | "tax" | "notice";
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
  const { corner, rank } = seatCorner(
    seat,
    viewState?.players.map((player) => player.seat) ?? [seat],
  );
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
      className="event-note pointed"
      // The medallion it speaks about is above it at the top of the window.
      data-point={corner.startsWith("top") ? "up" : "down"}
      data-corner={corner}
      data-tone={tone}
      data-moment={moment}
      initial={reducedMotion ? false : { opacity: 0, scale: 0.4 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ type: "spring", stiffness: 460, damping: 26 }}
      style={
        { "--reading": `${readingMs}ms`, "--stack": rank } as CSSProperties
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
