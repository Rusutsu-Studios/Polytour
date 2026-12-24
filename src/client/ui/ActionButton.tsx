import type { ComponentProps } from "react";
import { useLocale } from "../i18n.js";
import { useLasting } from "./useLasting.js";

/** Unavailable actions stay focusable so their explanation works by keyboard. */
export default function ActionButton({
  disabled,
  disabledReason,
  waiting = false,
  waitingReason,
  onClick,
  ...props
}: ComponentProps<"button"> & {
  disabledReason?: string;
  /**
   * The previous command still awaits its answer. The button is unavailable at
   * once, so no click is lost, but it only looks and says so when the wait
   * lasts.
   */
  waiting?: boolean;
  /** What a long wait is for, when it is not the room's answer. */
  waitingReason?: string;
}) {
  const { t } = useLocale();
  const lasting = useLasting(waiting);
  const unavailable = disabled || waiting;
  const reason = disabled
    ? disabledReason
    : lasting
      ? (waitingReason ??
        t("En attente de la réponse de la salle.", "Waiting for the room."))
      : undefined;
  return (
    <button
      {...props}
      aria-disabled={unavailable || undefined}
      data-brief={(!disabled && waiting && !lasting) || undefined}
      data-disabled-reason={reason}
      onClick={(event) => {
        if (unavailable) {
          event.preventDefault();
          return;
        }
        onClick?.(event);
      }}
    />
  );
}
