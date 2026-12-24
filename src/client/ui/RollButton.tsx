import { useEffect, useRef, useState } from "react";
import type { Seat } from "../../shared/engine/index.js";
import { diceCharge } from "../dice-charge.js";
import { useDirector } from "../director/director.js";
import { useLocale } from "../i18n.js";
import ActionButton from "./ActionButton.js";
import RollDice from "./RollDice.js";

/**
 * Your roll. A press throws the dice; holding the button first pulls them back,
 * and the longer it is held the harder they fly. The power is only for show.
 */
export default function RollButton({
  seat,
  label,
  blocked,
  blockedReason,
  onRoll,
}: {
  seat: Seat;
  label: string;
  blocked: boolean;
  blockedReason: string;
  /** With a power from 1 to 100 when the button was held. */
  onRoll: (power?: number) => void;
}) {
  const { t } = useLocale();
  const { reducedMotion } = useDirector();
  const [charging, setCharging] = useState(false);
  /** A finger thrown on release: its own click must not throw again. */
  const answered = useRef(false);
  const hold = () => {
    if (blocked || reducedMotion || charging) return;
    diceCharge.hold(seat);
    setCharging(true);
  };
  const leave = () => {
    diceCharge.cancel();
    setCharging(false);
  };
  const roll = () => {
    const power = diceCharge.release();
    setCharging(false);
    onRoll(power);
  };
  // The turn may end, or the room stop answering, under a held button.
  useEffect(() => {
    if (!blocked) return;
    diceCharge.cancel();
    setCharging(false);
  }, [blocked]);
  useEffect(() => () => diceCharge.cancel(), []);
  return (
    <ActionButton
      type="button"
      className="button primary roll-button"
      aria-label={label}
      title={
        reducedMotion
          ? undefined
          : t("Maintenez pour lancer plus fort", "Hold to throw harder")
      }
      data-charging={charging || undefined}
      // Sinks and waits: the dice usually fly before anyone notices.
      waiting={blocked}
      waitingReason={blockedReason}
      onPointerDown={(event) => {
        answered.current = false;
        if (event.button === 0) hold();
      }}
      onPointerUp={(event) => {
        // A long touch ends without a click: the finger throws as it lifts.
        if (event.pointerType !== "touch" || !charging) return;
        const under = document.elementFromPoint(event.clientX, event.clientY);
        if (!under || !event.currentTarget.contains(under)) return leave();
        answered.current = true;
        roll();
      }}
      onPointerLeave={(event) => {
        if (event.pointerType !== "touch") leave();
      }}
      onPointerCancel={leave}
      onBlur={leave}
      onContextMenu={(event) => {
        if (charging) event.preventDefault();
      }}
      onKeyDown={(event) => {
        if (event.key === " " && !event.repeat) hold();
        // Changing one's mind is not a throw, nor a way out of anything else.
        if (event.key === "Escape" && charging) {
          event.stopPropagation();
          leave();
        }
      }}
      onClick={() => {
        if (answered.current) answered.current = false;
        else roll();
      }}
    >
      <RollDice />
      {t("Lancer", "Roll")}
    </ActionButton>
  );
}
