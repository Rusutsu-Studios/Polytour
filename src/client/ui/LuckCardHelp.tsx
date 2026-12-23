import { motion } from "motion/react";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  type ChanceCard,
  chanceDeck,
  type GameConfig,
} from "../../shared/engine/index.js";
import { useDirector } from "../director/director.js";
import { useLocale } from "../i18n.js";
import CardArt from "./CardArt.js";
import {
  describeChanceCard,
  describeChanceCardDetails,
} from "./chance-display.js";
import Icon from "./Icon.js";
import { typeset } from "./PlaceSheet.js";
import "./MomentCard.css";
import "./LuckCardHelp.css";

/** A reference catalogue: browsing cards never draws or plays one. */
export default function LuckCardHelp({ config }: { config: GameConfig }) {
  const { t } = useLocale();
  const { reducedMotion } = useDirector();
  const id = useId();
  const [selected, setSelected] = useState<{
    card: ChanceCard;
    trigger: HTMLButtonElement;
  } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!selected || !dialog.current) return;
    const element = dialog.current;
    element.showModal();
    heading.current?.focus();
    return () => {
      element.close();
      if (selected.trigger.isConnected) selected.trigger.focus();
    };
  }, [selected]);

  const card = selected && describeChanceCard(selected.card, config);
  return (
    <>
      <section className="help-cards" aria-labelledby={`${id}-catalogue`}>
        <h3 id={`${id}-catalogue`} tabIndex={-1}>
          {t("Cartes Surprise", "Luck cards")}
        </h3>
        <p>
          {t(
            "Sur une case Surprise, piochez une de ces cartes. Sélectionnez une carte pour lire son effet.",
            "Draw one of these cards when you land on a Chance space. Select a card to read its effect.",
          )}
        </p>
        <ul className="luck-card-list">
          {[...new Set(chanceDeck(config))].map((entry) => {
            const presentation = describeChanceCard(entry, config);
            return (
              <li key={entry}>
                <button
                  type="button"
                  className="luck-card-button"
                  data-tone={presentation.tone}
                  aria-haspopup="dialog"
                  aria-expanded={selected?.card === entry}
                  aria-controls={`${id}-detail`}
                  onClick={(event) =>
                    setSelected({ card: entry, trigger: event.currentTarget })
                  }
                >
                  <CardArt className="luck-card-thumb" card={entry} />
                  <strong>{presentation.title}</strong>
                  <span className="luck-card-summary">
                    {typeset(presentation.badge)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      {selected &&
        card &&
        createPortal(
          <dialog
            ref={dialog}
            id={`${id}-detail`}
            className="moment-dialog luck-card-dialog"
            aria-labelledby={`${id}-title`}
            aria-describedby={`${id}-description`}
            onCancel={(event) => {
              event.preventDefault();
              event.stopPropagation();
              setSelected(null);
            }}
            onKeyDown={(event) => {
              if (event.key === "Tab") {
                const buttons = event.currentTarget.querySelectorAll("button");
                const first = buttons[0];
                const last = buttons[buttons.length - 1];
                if (!event.shiftKey && document.activeElement === last) {
                  event.preventDefault();
                  first?.focus();
                } else if (event.shiftKey && document.activeElement === first) {
                  event.preventDefault();
                  last?.focus();
                }
              }
              if (event.key !== "Escape") return;
              event.preventDefault();
              event.stopPropagation();
              setSelected(null);
            }}
            onClose={(event) => event.stopPropagation()}
          >
            <motion.article
              className="moment-card"
              data-tone={card.tone}
              initial={reducedMotion ? false : { opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.24, ease: [0.2, 0.75, 0.2, 1] }}
            >
              <div className="moment-picture">
                <div>
                  <CardArt wide card={selected.card} />
                </div>
                <button
                  type="button"
                  className="icon-button luck-card-close"
                  aria-label={t("Retour aux cartes", "Back to cards")}
                  onClick={() => setSelected(null)}
                >
                  <Icon name="close" />
                </button>
              </div>
              <div className="moment-copy">
                <h2 ref={heading} id={`${id}-title`} tabIndex={-1}>
                  {card.title}
                </h2>
                <strong className="luck-card-impact">
                  {typeset(card.badge)}
                </strong>
                <p id={`${id}-description`} className="luck-card-description">
                  {card.text}
                </p>
                <ul className="luck-card-notes">
                  {describeChanceCardDetails(selected.card, config).map(
                    (note) => (
                      <li key={note}>{note}</li>
                    ),
                  )}
                </ul>
              </div>
              <footer>
                <button
                  type="button"
                  className="button primary luck-card-back"
                  onClick={() => setSelected(null)}
                >
                  {t("Retour aux cartes", "Back to cards")}
                </button>
              </footer>
            </motion.article>
          </dialog>,
          document.body,
        )}
    </>
  );
}
