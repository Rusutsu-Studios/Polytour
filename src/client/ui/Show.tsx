import { motion } from "motion/react";
import {
  type ComponentPropsWithoutRef,
  type CSSProperties,
  type ReactNode,
  useRef,
} from "react";
import { createPortal } from "react-dom";
import type { Seat } from "../../shared/engine/index.js";
import { PLAYER_COLORS } from "./board-display.js";
import Icon from "./Icon.js";
import type { Mood } from "./PawnPortrait.js";
import PlayerAvatar from "./PlayerAvatar.js";
import { useModal } from "./useLeaving.js";
import "./Show.css";

/** Good news, bad news, or a plain announcement. */
export type ShowTone = "good" | "bad" | "plain";

const CONFETTI = Array.from({ length: 24 }, (_, index) => {
  // The golden angle spreads the pieces without a visible pattern.
  const angle = index * 2.39996;
  const reach = 17 + ((index * 7) % 19);
  return {
    x: Math.cos(angle) * reach * 1.35,
    y: Math.sin(angle) * reach - 9,
    turn: (index % 2 ? 1 : -1) * (220 + index * 23),
  };
});

/** One short burst of paper, thrown from the middle of its parent. */
export function Confetti() {
  return (
    <span className="show-confetti" aria-hidden="true">
      {CONFETTI.map(({ x, y, turn }) => (
        <i
          key={turn}
          style={
            {
              "--x": `${x}em`,
              "--y": `${y}em`,
              "--turn": `${turn}deg`,
            } as CSSProperties
          }
        />
      ))}
    </span>
  );
}

/**
 * The modal a moment plays in. Escape or its button hands the game back at
 * once, and the band closes over a page that already answers.
 */
export function ShowDialog({
  className,
  obscured = false,
  onDone,
  children,
  ...attributes
}: Omit<ComponentPropsWithoutRef<"dialog">, "onKeyDown" | "onCancel"> & {
  /** Another modal took over: this one waits closed. */
  obscured?: boolean;
  onDone: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useModal(dialog, !obscured);
  return createPortal(
    <dialog
      {...attributes}
      ref={dialog}
      className={`show-dialog ${className ?? ""}`}
      onKeyDown={(event) => {
        if (event.key === "Escape") event.stopPropagation();
      }}
      onCancel={(event) => {
        event.preventDefault();
        onDone();
      }}
    >
      {children}
    </dialog>,
    document.body,
  );
}

/**
 * An event takes the stage: a tilted band of rays runs across the window, a
 * large drawing breaks out of it on the left and the words stand on the right.
 */
export default function Show({
  tone,
  art,
  reducedMotion,
  className = "",
  children,
}: {
  tone: ShowTone;
  art: ReactNode;
  reducedMotion: boolean;
  className?: string;
  children: ReactNode;
}) {
  const bad = tone === "bad";
  return (
    <article className={`show ${className}`} data-tone={tone}>
      <div className="show-stage">
        <motion.div
          className="show-art"
          initial={
            reducedMotion
              ? false
              : bad
                ? { opacity: 0, y: "-42em", rotate: 7 }
                : { opacity: 0, scale: 0.35, rotate: -22 }
          }
          animate={{ opacity: 1, scale: 1, y: 0, rotate: 0 }}
          transition={
            bad
              ? {
                  delay: 0.1,
                  opacity: { delay: 0.1, duration: 0.05 },
                  type: "spring",
                  stiffness: 420,
                  damping: 24,
                  mass: 1.4,
                }
              : { delay: 0.1, type: "spring", stiffness: 340, damping: 17 }
          }
        >
          {tone === "good" && !reducedMotion && <Confetti />}
          {art}
        </motion.div>
        <div className="show-copy">
          {/* Under everything, and as high as the words need. */}
          <motion.div
            className="show-band"
            aria-hidden="true"
            initial={reducedMotion ? false : { scaleY: 0 }}
            animate={{ scaleY: 1 }}
            transition={{ duration: 0.24, ease: [0.2, 0.8, 0.3, 1] }}
          >
            <i className="show-rays" />
          </motion.div>
          {children}
        </div>
      </div>
    </article>
  );
}

/**
 * The title lands like a rubber stamp once the drawing is in place, from a
 * size that still fits the window.
 */
export function ShowTitle({
  id,
  children,
  reducedMotion,
  size = "large",
}: {
  id: string;
  children: string;
  reducedMotion: boolean;
  /** A whole sentence is set smaller than a name. */
  size?: "large" | "sentence";
}) {
  // The longest word decides how large the title can be without breaking it.
  const word = Math.max(...children.split(/[\s-]/).map((part) => part.length));
  return (
    <motion.h2
      id={id}
      className="show-title"
      data-size={size}
      style={{ "--word": word } as CSSProperties}
      initial={reducedMotion ? false : { opacity: 0, scale: 1.25 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ delay: 0.3, duration: 0.2, ease: [0.5, 0, 0.9, 0.6] }}
    >
      {children}
    </motion.h2>
  );
}

/** Whose event it is: their face, their name on a ribbon, and what happened. */
export function ShowPlayer({
  seat,
  name,
  mood,
  children,
}: {
  seat: Seat;
  name: string;
  mood: Mood;
  children: ReactNode;
}) {
  return (
    <header
      className="show-player"
      style={{ "--player-color": PLAYER_COLORS[seat] } as CSSProperties}
    >
      <PlayerAvatar seat={seat} mood={mood} />
      <strong>{name}</strong>
      <span>{children}</span>
    </header>
  );
}

/** Continue carries its own clock: the lip of the button runs out. */
export function ShowContinue({
  className = "",
  readingMs,
  onClick,
  children,
}: {
  className?: string;
  readingMs: number;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={`button primary show-continue ${className}`}
      onClick={onClick}
    >
      {children}
      <Icon name="arrow" size={22} />
      <ShowClock readingMs={readingMs} />
    </button>
  );
}

/** The reading time running out along the foot of its button. */
export function ShowClock({ readingMs }: { readingMs: number }) {
  return (
    <span className="show-clock chance-reading" aria-hidden="true">
      <motion.i
        initial={{ scaleX: 1 }}
        animate={{ scaleX: 0 }}
        transition={{ duration: readingMs / 1000, ease: "linear" }}
      />
    </span>
  );
}
