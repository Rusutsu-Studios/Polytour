import type { ComponentProps } from "react";
import { useLocale } from "../i18n.js";

/** Unavailable actions stay focusable so their explanation works by keyboard. */
export default function ActionButton({
  disabled,
  disabledReason,
  waiting = false,
  onClick,
  ...props
}: ComponentProps<"button"> & {
  disabledReason?: string;
  /**
   * The server has not answered the last command yet, so another one would be
   * lost. The button keeps its look for the length of a normal answer.
   */
  waiting?: boolean;
}) {
  const { t } = useLocale();
  return (
    <button
      {...props}
      aria-disabled={disabled || waiting || undefined}
      data-waiting={(waiting && !disabled) || undefined}
      data-disabled-reason={
        disabled
          ? disabledReason
          : waiting
            ? t("En attente de confirmation.", "Waiting for confirmation.")
            : undefined
      }
      onClick={(event) => {
        if (disabled || waiting) {
          event.preventDefault();
          return;
        }
        onClick?.(event);
      }}
    />
  );
}
