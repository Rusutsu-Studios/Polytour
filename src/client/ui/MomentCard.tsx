import { motion } from "motion/react";
import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
} from "react";
import type { PublicState, Seat } from "../../shared/engine/index.js";
import { useLocale } from "../i18n.js";
import { PLAYER_COLORS } from "./board-display.js";
import Icon from "./Icon.js";
import PlayerAvatar from "./PlayerAvatar.js";
import { useSheetMotion } from "./sheet-motion.js";
import "./MomentCard.css";

const EASE = [0.2, 0.75, 0.2, 1] as const;

/**
 * What just happened to a player: a picture, whom it is about, and one
 * sentence. About someone on this screen it takes the stage. About anyone else
 * it is a note in the corner: the board stays in view and in reach.
 */
export default function MomentCard({
  ref,
  name,
  kind,
  bad = false,
  staged,
  obscured,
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
  ref: RefObject<HTMLDialogElement | null>;
  /** Prefix of the class names and ids of the dialog. */
  name: "chance" | "notice";
  kind: "card" | "tax" | "notice";
  bad?: boolean;
  staged: boolean;
  /** The pause menu is in front. */
  obscured: boolean;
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
  useSheetMotion(ref, staged ? "centre" : "right", {
    scrim: staged,
    shown: !obscured,
  });
  useLayoutEffect(() => {
    const element = ref.current;
    if (!staged || obscured || !element) return;
    element.showModal();
    return () => element.close();
  }, [ref, staged, obscured]);
  // A note never takes the focus, so Escape reaches it from anywhere.
  useEffect(() => {
    if (staged || obscured) return;
    const close = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || document.querySelector("dialog:modal"))
        return;
      event.preventDefault();
      event.stopPropagation();
      onDone();
    };
    window.addEventListener("keydown", close, true);
    return () => window.removeEventListener("keydown", close, true);
  }, [staged, obscured, onDone]);
  const travel = reducedMotion || !staged;
  return (
    <dialog
      ref={ref}
      className={`moment-dialog seat-scope ${name}-dialog`}
      data-moment={kind}
      data-staged={staged}
      open={staged ? undefined : !obscured}
      aria-labelledby={`${name}-title`}
      aria-describedby={`${name}-description`}
      style={{ "--seat": PLAYER_COLORS[seat] } as CSSProperties}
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
        initial={travel ? false : { opacity: 0, y: 28, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.32, ease: EASE, opacity: { duration: 0.12 } }}
      >
        <div className="moment-picture">
          <motion.div
            initial={travel ? false : { scale: 1.18 }}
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
          {staged ? (
            <button type="button" className="button primary" onClick={onDone}>
              {t("Continuer", "Continue")}
            </button>
          ) : (
            <button
              type="button"
              className="icon-button"
              aria-label={t("Continuer", "Continue")}
              onClick={onDone}
            >
              <Icon name="close" size={18} />
            </button>
          )}
        </footer>
      </motion.article>
    </dialog>
  );
}
