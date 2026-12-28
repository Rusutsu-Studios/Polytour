import { useEffect, useRef } from "react";
import type { GameConfig } from "../../shared/engine/index.js";
import { chanceDeck } from "../../shared/engine/index.js";
import type { RoomConfig } from "../../shared/protocol/index.js";
import { en, translate as t } from "../i18n.js";
import { type Card, cardSubject } from "./CardArt.js";
import DiceExplanation from "./DiceExplanation.js";
import Icon from "./Icon.js";
import LuckCardHelp from "./LuckCardHelp.js";
import "./Help.css";

/** A rule's picture: the painted subject of a card about the same thing. */
function RuleArt({ card }: { card: Card }) {
  return (
    <span className="rule-art" aria-hidden="true">
      <img src={cardSubject(card)} alt="" loading="lazy" draggable={false} />
    </span>
  );
}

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
      className="help-dialog"
      aria-labelledby="help-heading"
      onCancel={onClose}
      onClose={onClose}
    >
      <header className="toy-plate">
        <div>
          <h2 id="help-heading" className="stroked">
            {t("Manuel", "Manual")}
          </h2>
          <p>
            {t(
              "Une partie de 2 à 8 joueurs, avec des amis ou des bots.",
              "Two to eight players, with friends or bots.",
            )}
          </p>
        </div>
        <button
          type="button"
          className="icon-button"
          aria-label={t("Fermer les règles", "Close rules")}
          onClick={onClose}
        >
          <Icon name="close" />
        </button>
      </header>
      <div className="help-pages">
        <div className="help-rules">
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
              en`View all ${new Set(chanceDeck(config)).size} luck cards`,
            )}
            <Icon name="arrow" size={15} />
          </button>
          <ol className="rules-list">
            <li>
              <RuleArt card="Roll Again" />
              <b>{t("Lancez et voyagez", "Roll and move")}</b>
              <span>
                {t(
                  "Deux dés vous déplacent. Un double vous offre un nouveau lancer si cette option est activée\u00a0; trois doubles vous envoient sur l’île.",
                  "Move using two dice. Doubles grant another roll when that rule is enabled; three doubles send you to the island.",
                )}
                {config.startExtraRoll === true &&
                  t(
                    " S’arrêter sur le départ vous fait aussi rejouer.",
                    " Landing on Start also lets you roll again.",
                  )}
                {t(
                  " Gardez le bouton appuyé pour lancer plus fort : c’est pour le spectacle, le résultat reste au hasard.",
                  " Hold the button to throw harder: it is only for show, the result stays random.",
                )}
              </span>
            </li>
            <li>
              <RuleArt card="Contractor" />
              <b>{t("Achetez et construisez", "Buy and build")}</b>
              <span>
                {t(
                  "Choisissez un terrain ou un bâtiment. Vos visiteurs paient le loyer\u00a0; les monopoles (toutes les villes d’un pays), les festivals et le championnat l’augmentent.",
                  "Choose land or a building. Other players pay rent when they land there; monopolies (every city of a country), festivals and the championship increase the rent.",
                )}
                {config.hotelsAllowed === false &&
                  t(
                    " Cette salle se joue sans hôtels : trois maisons au plus par ville.",
                    " This room plays without Hotels: three houses at most per city.",
                  )}
              </span>
            </li>
            <li>
              <RuleArt card="Taxes" />
              <b>{t("Gardez une réserve", "Keep cash in reserve")}</b>
              <span>
                {t(
                  "Un rachat peut renverser la partie. Vendez des propriétés si vous devez payer plus que votre trésorerie.",
                  "A buyout can change ownership. Sell properties if a payment exceeds your cash.",
                )}
                {config.debtLimitedToAssets === true &&
                  t(
                    " Si tout vendre ne suffit pas, c’est la faillite : l’autre joueur reçoit seulement ce qu’il vous reste.",
                    " If selling everything is not enough, you go bankrupt: the other player gets only what you have left.",
                  )}
              </span>
            </li>
            <li>
              <RuleArt card="Stadium Call" />
              <b>{t("Visez la victoire", "Winning the game")}</b>
              <span>
                {t(
                  "Dernier joueur debout, trois monopoles, une ligne complète ou les quatre plages\u00a0: plusieurs routes mènent à la victoire selon les réglages. À la fin du temps, la plus grande fortune (argent et propriétés) gagne. Celle de chacun est affichée sous son pion\u00a0; sur un téléphone, touchez un joueur pour la voir.",
                  "Win by being the last player standing, holding three monopolies, owning a whole side or all four beaches, depending on the room settings. When time runs out, highest net worth (cash and properties) wins. It is shown under each player’s pawn; on a phone, tap a player to see it.",
                )}
              </span>
            </li>
          </ol>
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
        {open && <LuckCardHelp config={config} />}
      </div>
      <footer className="help-foot">
        <button type="button" className="button primary" onClick={onClose}>
          {t("C’est parti", "Got it")}
          <Icon name="arrow" />
        </button>
      </footer>
    </dialog>
  );
}
