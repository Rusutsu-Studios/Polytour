import { motion } from "motion/react";
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
} from "react";
import { ECONOMY } from "../../shared/board/index.js";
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
 * band would, and Escape or its button passes on. The next player of the same
 * corner makes room for it, as tall as its words are (EventNote.css).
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
  const seats = viewState?.players.map((player) => player.seat) ?? [seat];
  const { corner, rank } = seatCorner(seat, seats);
  const note = useRef<HTMLElement>(null);
  // Before the paint, so the neighbour never starts towards an old height.
  useLayoutEffect(() => {
    const element = note.current;
    element
      ?.closest<HTMLElement>(".game-shell")
      ?.style.setProperty("--note-height", `${element.offsetHeight}px`);
  });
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
      data-rank={rank}
      data-crowded={seats.length > ECONOMY.standardPlayers || undefined}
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
