import { useEffect, useState } from "react";
import { translate as t } from "../i18n.js";

export default function MatchClock({
  deadline,
  finished,
  pausedAt,
}: {
  deadline: number | null;
  finished: boolean;
  pausedAt: number | null;
}) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (finished || deadline === null || pausedAt !== null) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [deadline, finished, pausedAt]);
  if (deadline === null) return null;
  const seconds = finished
    ? 0
    : Math.max(0, Math.ceil((deadline - (pausedAt ?? now)) / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const text = `${hours ? `${hours}:` : ""}${hours ? String(minutes).padStart(2, "0") : minutes}:${String(seconds % 60).padStart(2, "0")}`;
  return (
    <time
      className="match-clock"
      dateTime={`PT${seconds}S`}
      title={t("Temps de partie restant", "Time remaining")}
    >
      {text}
    </time>
  );
}
