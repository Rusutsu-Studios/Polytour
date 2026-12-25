import { useEffect, useRef, useState } from "react";
import { useLocale } from "../i18n.js";
import Icon from "./Icon.js";
import "./HoldToShow.css";

/** A shorter press is taken for a click, and the button says what to do. */
const A_CLICK_MS = 350;
const HINT_MS = 2200;
/** Without a hand to hold it, as with a screen reader, it closes by itself. */
const UNHELD_MS = 10_000;

const HOLD_KEYS = new Set(["Enter", " ", "Spacebar"]);

/**
 * With Streamer on, codes stay off the picture. This button shows one for as long
 * as a finger, the mouse or the OK key of a remote stays on it: letting go is
 * enough to hide it again, and nothing can be left open by mistake.
 */
export default function HoldToShow({
  held,
  onHeld,
  compact = false,
  className = compact ? "icon-button" : "button ink",
}: {
  held: boolean;
  onHeld: (held: boolean) => void;
  /** Only the eye, beside a code written in a line. */
  compact?: boolean;
  className?: string;
}) {
  const { t } = useLocale();
  const [hint, setHint] = useState(false);
  const report = useRef(onHeld);
  report.current = onHeld;
  const since = useRef<number | null>(null);
  const releasedAt = useRef(Number.NEGATIVE_INFINITY);
  const press = () => {
    if (since.current !== null) return;
    since.current = performance.now();
    setHint(false);
    report.current(true);
  };
  // The hand can let go anywhere, and the window can lose it on the way.
  useEffect(() => {
    const release = () => {
      if (since.current === null) return;
      setHint(performance.now() - since.current < A_CLICK_MS);
      since.current = null;
      releasedAt.current = performance.now();
      report.current(false);
    };
    const key = (event: KeyboardEvent) => {
      if (HOLD_KEYS.has(event.key)) release();
    };
    const hidden = () => {
      if (document.visibilityState === "hidden") release();
    };
    const pointer = ["pointerup", "pointercancel", "blur"] as const;
    for (const name of pointer) window.addEventListener(name, release);
    window.addEventListener("keyup", key, true);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      for (const name of pointer) window.removeEventListener(name, release);
      window.removeEventListener("keyup", key, true);
      document.removeEventListener("visibilitychange", hidden);
      if (since.current !== null) report.current(false);
    };
  }, []);
  useEffect(() => {
    if (!hint) return;
    const timer = setTimeout(() => setHint(false), HINT_MS);
    return () => clearTimeout(timer);
  }, [hint]);
  const [unheld, setUnheld] = useState(false);
  useEffect(() => {
    if (!unheld) return;
    const timer = setTimeout(() => {
      setUnheld(false);
      report.current(false);
    }, UNHELD_MS);
    return () => clearTimeout(timer);
  }, [unheld]);
  const label = held
    ? t("Relâchez pour cacher", "Release to hide")
    : hint
      ? t("Gardez appuyé", "Keep holding")
      : t("Maintenir pour voir", "Hold to show");
  return (
    <button
      type="button"
      className={`${className} hold-to-show`}
      aria-label={compact ? label : undefined}
      title={compact ? label : undefined}
      aria-pressed={held}
      data-held={held || undefined}
      onPointerDown={(event) => {
        if (event.button === 0) press();
      }}
      onKeyDown={(event) => {
        if (!HOLD_KEYS.has(event.key)) return;
        event.preventDefault();
        press();
      }}
      // A click nobody pressed for comes from an assistive tool. Some browsers
      // also send one as the space bar comes up.
      onClick={(event) => {
        if (event.detail !== 0 || since.current !== null) return;
        if (performance.now() - releasedAt.current < A_CLICK_MS) return;
        setUnheld(!held);
        onHeld(!held);
      }}
      // A long press opens no menu over the code.
      onContextMenu={(event) => event.preventDefault()}
    >
      <Icon name="eye" size={22} />
      {!compact && <span>{label}</span>}
    </button>
  );
}
