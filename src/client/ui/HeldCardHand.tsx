import { AnimatePresence, motion } from "motion/react";
import { type ReactNode, useId, useState } from "react";
import { createPortal } from "react-dom";
import type { GameConfig, KeepCard } from "../../shared/engine/index.js";
import { useDirector } from "../director/director.js";
import { useLocale } from "../i18n.js";
import CardArt from "./CardArt.js";
import { cardName, describeChanceCard } from "./chance-display.js";
import "./HeldCardHand.css";

const PREVIEW_WIDTH = 332;

/** What each kept card does, in one sign: wings, a discount, a boat. */
const SIGNS: Record<KeepCard, ReactNode> = {
  "Guardian Angel": (
    <>
      <ellipse cx="7" cy="2.3" rx="2.9" ry="1.2" />
      <path
        d="M6.3 12.8C2.8 12.6.7 9.9.7 5.4c2.5.3 4.9 1.7 5.6 4Zm1.4 0c3.5-.2 5.6-2.9 5.6-7.4-2.5.3-4.9 1.7-5.6 4Z"
        fill="currentColor"
        stroke="none"
      />
    </>
  ),
  Coupon: (
    <>
      <path d="M11.4 2.2 2.6 11.8" />
      <circle cx="3.6" cy="3.8" r="1.9" />
      <circle cx="10.4" cy="10.2" r="1.9" />
    </>
  ),
  Escape: (
    <path
      d="M7.7.6v7.7h5C12.5 5 10.8 2.2 7.7.6ZM6.4 2.9v5.4H2.2ZM.9 9.6h12.2l-2.2 3.4H3.1Z"
      fill="currentColor"
      stroke="none"
    />
  ),
};

/** Kept cards beside the balance; hovering or focusing one shows it large. */
export default function HeldCardHand({
  cards,
  config,
}: {
  cards: readonly KeepCard[];
  config: GameConfig;
}) {
  const { reducedMotion } = useDirector();
  const { t } = useLocale();
  const id = useId();
  const [open, setOpen] = useState<{
    card: KeepCard;
    x: number;
    bottom: number;
    zoom: number;
  } | null>(null);
  // Centred on the mini card, outside the HUD so the cash stays readable.
  const show = (card: KeepCard) => (event: { currentTarget: HTMLElement }) => {
    const chip = event.currentTarget.getBoundingClientRect();
    const hud = (
      event.currentTarget.closest(".player-card") ?? event.currentTarget
    ).getBoundingClientRect();
    setOpen({
      card,
      x: chip.left + chip.width / 2,
      bottom: hud.bottom,
      zoom: event.currentTarget.currentCSSZoom ?? 1,
    });
  };
  const hide = () => setOpen(null);
  const face = open ? describeChanceCard(open.card, config) : null;
  // The HUD body clips its overflow, so the preview lives on the page.
  const preview = (
    <AnimatePresence>
      {open && face && (
        <motion.div
          key={open.card}
          id={id}
          role="tooltip"
          className="held-preview"
          data-card={open.card}
          style={{
            width: PREVIEW_WIDTH,
            // The preview grows like the line on large screens, while the
            // measured boxes are already in screen pixels.
            left:
              Math.min(
                Math.max(8, open.x - (PREVIEW_WIDTH * open.zoom) / 2),
                window.innerWidth - PREVIEW_WIDTH * open.zoom - 8,
              ) / open.zoom,
            top: open.bottom / open.zoom + 12,
            transformOrigin: "50% 0",
          }}
          initial={reducedMotion ? false : { opacity: 0, scale: 0.92, y: -8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{
            opacity: 0,
            transition: { duration: reducedMotion ? 0 : 0.1 },
          }}
          transition={{ duration: 0.2, ease: [0.2, 0.75, 0.2, 1] }}
        >
          <CardArt card={open.card} />
          <strong>{face.title}</strong>
          <span>{face.badge}</span>
          <p>{face.text}</p>
        </motion.div>
      )}
    </AnimatePresence>
  );
  return (
    <span className="held-hand">
      {cards.map((card) => (
        <button
          key={card}
          type="button"
          className="held-mini"
          data-card={card}
          aria-label={t(
            `Carte « ${cardName(card)} »`,
            `Card “${cardName(card)}”`,
          )}
          aria-describedby={open?.card === card ? id : undefined}
          onPointerEnter={show(card)}
          onPointerLeave={hide}
          onFocus={show(card)}
          onBlur={hide}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              hide();
            }
          }}
        >
          <svg
            viewBox="0 0 14 14"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            aria-hidden="true"
            focusable="false"
          >
            {SIGNS[card]}
          </svg>
        </button>
      ))}
      {createPortal(preview, document.body)}
    </span>
  );
}
