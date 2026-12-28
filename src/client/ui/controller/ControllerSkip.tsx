import { useEffect, useState } from "react";
import { SEEN_MS } from "../../director/moments.js";
import { useLocale } from "../../i18n.js";
import Icon from "../Icon.js";

/**
 * Passes on what is read on the television, for everybody in front of it: a
 * computer has the same button on the card itself. It answers after a moment, so
 * that the second tap of a hurry never passes on a card nobody has seen.
 */
export default function ControllerSkip({
  everybody,
  onSkip,
}: {
  /** The television and the other phones follow. */
  everybody: boolean;
  onSkip: () => void;
}) {
  const { t } = useLocale();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), SEEN_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <button
      type="button"
      className="button primary ctl-skip"
      aria-disabled={!ready || undefined}
      aria-label={
        everybody
          ? t("Passer pour toute la table", "Skip for the whole table")
          : undefined
      }
      onClick={() => {
        if (ready) onSkip();
      }}
    >
      {t("Passer", "Skip")}
      <Icon name="arrow" size={24} />
    </button>
  );
}
