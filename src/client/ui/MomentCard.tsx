import { motion } from "motion/react";
import type { CSSProperties, ReactNode, Ref } from "react";
import type { PublicState, Seat } from "../../shared/engine/index.js";
import { useLocale } from "../i18n.js";
import { PLAYER_COLORS } from "./board-display.js";
import PlayerAvatar from "./PlayerAvatar.js";
import "./MomentCard.css";

const EASE = [0.2, 0.75, 0.2, 1] as const;

/**
 * What just happened to a player, for everyone to read: a large picture, whom
 * it is about, and one sentence. It closes by itself when the line runs out.
 */
export default function MomentCard({
  ref,
  name,
  kind,
  bad = false,
  seat,
  state,
  label,
  title,
  picture,
  children,
  readingMs,
  reducedMotion,
  onDone,
}: {
  ref: Ref<HTMLDialogElement>;
  /** Prefix of the class names and ids of the dialog. */
  name: "chance" | "notice";
  kind: "card" | "tax" | "notice";
  bad?: boolean;
  seat: Seat;
  state: PublicState;
  /** The sort of event, beside the player's name. */
  label: string;
  title: string;
  picture: ReactNode;
  /** The sentence, in a paragraph that carries the `-description` id. */
  children: ReactNode;
  readingMs: number;
  reducedMotion: boolean;
  onDone: () => void;
}) {
  const { t } = useLocale();
  const player = state.players.find((entry) => entry.seat === seat);
  return (
    <dialog
      ref={ref}
      className={`moment-dialog ${name}-dialog`}
      data-moment={kind}
      aria-labelledby={`${name}-title`}
      aria-describedby={`${name}-description`}
      style={{ "--moment-player": PLAYER_COLORS[seat] } as CSSProperties}
      onKeyDown={(event) => {
        if (event.key === "Escape") event.stopPropagation();
      }}
      onCancel={(event) => {
        event.preventDefault();
        onDone();
      }}
    >
      <motion.article
        className={`moment-card ${name}-card`}
        data-bad={bad}
        initial={reducedMotion ? false : { opacity: 0, y: 28, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.32, ease: EASE }}
      >
        <div className="moment-picture">
          <motion.div
            initial={reducedMotion ? false : { scale: 1.18 }}
            animate={{ scale: 1 }}
            transition={{ duration: 0.9, ease: EASE }}
          >
            {picture}
          </motion.div>
          <div className={`moment-reading ${name}-reading`} aria-hidden="true">
            <motion.i
              initial={{ scaleX: 1 }}
              animate={{ scaleX: 0 }}
              transition={{ duration: readingMs / 1000, ease: "linear" }}
            />
          </div>
        </div>
        <header>
          <PlayerAvatar seat={seat} />
          <strong>{player?.name ?? t("Joueur", "Player")}</strong>
          <span>{label}</span>
        </header>
        <div className="moment-copy">
          <h2 id={`${name}-title`}>{title}</h2>
          {children}
        </div>
        <footer>
          <button type="button" className="button primary" onClick={onDone}>
            {t("Continuer", "Continue")}
          </button>
        </footer>
      </motion.article>
    </dialog>
  );
}
