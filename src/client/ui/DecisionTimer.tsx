import { en, useLocale } from "../i18n.js";

/** The seconds left to answer, on every surface that asks something. */
export default function DecisionTimer({ seconds }: { seconds: number }) {
  const { t } = useLocale();
  return (
    <span
      className="tray-timer"
      role="timer"
      data-urgent={seconds <= 10}
      aria-label={t(
        `${seconds} secondes restantes`,
        en`${seconds} seconds remaining`,
      )}
    >
      {seconds}s
    </span>
  );
}
