import type { ComponentProps, KeyboardEvent, ReactNode } from "react";
import ActionButton from "./ActionButton.js";
import Icon from "./Icon.js";

const STEPS: Record<string, number | undefined> = {
  ArrowDown: 1,
  ArrowRight: 1,
  ArrowUp: -1,
  ArrowLeft: -1,
};

/**
 * The arrow keys go from one answer to the next and choose it, as in any group
 * of radio buttons. A locked answer can be reached, so its reason can be read.
 */
export function stepChoice(event: KeyboardEvent<HTMLElement>) {
  const rows = Array.from(
    event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]'),
  );
  const step = STEPS[event.key];
  if (rows.length === 0 || event.ctrlKey || event.metaKey || event.altKey)
    return;
  const held = rows.indexOf(document.activeElement as HTMLElement);
  // From the title of the sheet, the keys start at the answer chosen for now.
  const from =
    held >= 0
      ? held
      : rows.findIndex((row) => row.getAttribute("aria-checked") === "true");
  const next =
    event.key === "Home"
      ? 0
      : event.key === "End"
        ? rows.length - 1
        : step === undefined
          ? -1
          : (from + step + rows.length) % rows.length;
  if (next < 0) return;
  event.preventDefault();
  event.stopPropagation();
  rows[next].focus();
  rows[next].click();
}

/** The answers of a sheet, one per line: exactly one is chosen. */
export function ChoiceRows({
  label,
  className = "",
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      role="radiogroup"
      className={`place-rows ${className}`}
      aria-label={label}
      onKeyDown={stepChoice}
    >
      {children}
    </div>
  );
}

/** One answer: a radio button that reads as a line of a table. */
export function ChoiceRow({
  checked,
  locked = false,
  className = "",
  children,
  ...props
}: Omit<ComponentProps<typeof ActionButton>, "role"> & {
  checked: boolean;
  /** Not among the answers yet: it stays in view with a lock. */
  locked?: boolean;
}) {
  return (
    <ActionButton
      {...props}
      type="button"
      role="radio"
      className={`place-row ${className}`}
      aria-checked={checked}
      data-locked={locked}
      tabIndex={checked ? 0 : -1}
    >
      <span className="place-row-mark" aria-hidden="true">
        {locked && <Icon name="lock" size={18} />}
      </span>
      {children}
    </ActionButton>
  );
}
