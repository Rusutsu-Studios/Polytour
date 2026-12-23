import { useEffect, useRef } from "react";
import { chanceDeck, type GameConfig } from "../../shared/engine/index.js";
import type { RoomConfig } from "../../shared/protocol/index.js";
import { translate as t } from "../i18n.js";
import CardArt from "./CardArt.js";
import DiceExplanation from "./DiceExplanation.js";
import Icon from "./Icon.js";
import LuckCardHelp from "./LuckCardHelp.js";
import "./Help.css";

export default function Help({
  open,
  onClose,
  mode,
  config,
}: {
  open: boolean;
  onClose: () => void;
  mode: RoomConfig["randomnessMode"];
  config: GameConfig;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);
  return (
    <dialog
      ref={dialog}
      className="side-sheet sheet help-dialog"
      aria-labelledby="help-heading"
      onCancel={onClose}
      onClose={onClose}
    >
      <header className="sheet-header">
        <h2 id="help-heading">{t("Comment jouer", "How to play")}</h2>
        <button
          type="button"
          className="icon-button"
          aria-label={t("Fermer les règles", "Close rules")}
          onClick={onClose}
        >
          <Icon name="close" />
        </button>
      </header>
      <div className="sheet-body">
        <p className="help-lead">
          {t(
            "Une partie de 2 à 4 joueurs, avec des amis ou des bots.",
            "Two to four players, with friends or bots.",
          )}
        </p>
        <button
          type="button"
          className="text-button help-card-shortcut"
          onClick={() =>
            dialog.current
              ?.querySelector<HTMLElement>(".help-cards h3")
              ?.focus()
          }
        >
          {t(
            `Voir les ${new Set(chanceDeck(config)).size} cartes Surprise`,
            `View all ${new Set(chanceDeck(config)).size} luck cards`,
          )}
          <Icon name="arrow" size={15} />
        </button>
        <ol className="rules-list">
          <li>
            <CardArt card="Roll Again" />
            <b>{t("Lancez et voyagez", "Roll and move")}</b>
            <span>
              {t(
                "Deux dés vous déplacent. Un double vous offre un nouveau lancer si cette option est activée ; trois doubles vous envoient sur l’île.",
                "Move using two dice. Doubles grant another roll when that rule is enabled; three doubles send you to the island.",
              )}
            </span>
          </li>
          <li>
            <CardArt card="Contractor" />
            <b>{t("Achetez et construisez", "Buy and build")}</b>
            <span>
              {t(
                "Choisissez un terrain ou un bâtiment. Vos visiteurs paient le loyer ; les monopoles, les festivals et le championnat l’augmentent.",
                "Choose land or a building. Other players pay rent when they land there; complete countries, festivals and the championship increase the rent.",
              )}
            </span>
          </li>
          <li>
            <CardArt card="Windfall" />
            <b>{t("Gardez une réserve", "Keep cash in reserve")}</b>
            <span>
              {t(
                "Un rachat peut renverser la partie. Vendez des propriétés si vous devez payer plus que votre trésorerie.",
                "A buyout can change ownership. Sell properties if a payment exceeds your cash.",
              )}
            </span>
          </li>
          <li>
            <CardArt card="Stadium Call" />
            <b>{t("Visez la victoire", "Winning the game")}</b>
            <span>
              {t(
                "Dernier joueur debout, trois monopoles, une ligne complète ou les quatre plages : plusieurs routes mènent à la victoire selon les réglages. À la fin du temps, la fortune totale départage les joueurs.",
                "Win by being the last player standing, owning three complete countries, owning a whole side or all four beaches, depending on the room settings. When time runs out, highest net worth wins.",
              )}
            </span>
          </li>
        </ol>
        {open && <LuckCardHelp config={config} />}
        <section className="help-dice" aria-labelledby="help-dice-heading">
          <h3 id="help-dice-heading">
            {t("Le tirage des dés", "How dice are rolled")}
          </h3>
          {mode === "secure" ? (
            <DiceExplanation />
          ) : (
            <p>
              {t(
                "Cette ancienne salle conserve ses dés drand : chaque lancer attend un signal public et sa signature vérifiée.",
                "This older room keeps its drand dice: each roll waits for a public beacon and a verified signature.",
              )}
            </p>
          )}
        </section>
      </div>
      <footer className="sheet-footer">
        <button type="button" className="button primary" onClick={onClose}>
          {t("C’est parti", "Got it")}
        </button>
      </footer>
    </dialog>
  );
}
