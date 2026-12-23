import type {
  RandomnessStatus,
  RoomConfig,
} from "../../shared/protocol/index.js";
import { translate as t } from "../i18n.js";
import DiePips from "./DiePips.js";
import Icon from "./Icon.js";
import "./RandomnessPanel.css";

/** The last roll, face up; two blank dice before the first one. */
function LastRoll({ dice }: { dice?: readonly [number, number] }) {
  return (
    <svg className="proof-dice" viewBox="-1 -1 102 46" aria-hidden="true">
      {[0, 1].map((index) => (
        <g key={index} transform={`translate(${index * 56} 0)`}>
          <rect width="44" height="44" rx="10" data-blank={!dice} />
          {dice && <DiePips value={dice[index]} fill="currentColor" />}
        </g>
      ))}
    </svg>
  );
}

/** Where the dice come from, and the evidence when a room keeps some. */
export default function RandomnessPanel({
  value,
  mode,
  onHelp,
}: {
  value: RandomnessStatus | null;
  mode: RoomConfig["randomnessMode"];
  onHelp: () => void;
}) {
  const proof = value?.proof;
  const commitment = value?.commitment ?? proof;
  function downloadProof() {
    if (!proof) return;
    const href = URL.createObjectURL(
      new Blob([JSON.stringify(proof, null, 2)], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = href;
    link.download = `polytour-dice-${proof.round ?? "crypto"}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  }
  if (mode === "secure")
    return (
      <div className="proof-panel">
        <div className="proof-roll">
          <LastRoll dice={proof?.dice} />
          <p>
            <span className={proof ? "proof-result" : undefined}>
              {proof
                ? t(
                    `Dernier lancer : ${proof.dice[0]} + ${proof.dice[1]}`,
                    `Last roll: ${proof.dice[0]} + ${proof.dice[1]}`,
                  )
                : t("Aucun lancer pour le moment.", "No rolls yet.")}
            </span>
            <small>
              {t("Dés cryptographiques serveur", "Server-generated dice")}
            </small>
          </p>
        </div>
        <button type="button" className="button secondary" onClick={onHelp}>
          {t("Comment fonctionnent les dés ?", "How are the dice rolled?")}
        </button>
      </div>
    );
  return (
    <div className="proof-panel">
      <div className="proof-roll">
        <LastRoll dice={proof?.dice} />
        <p>
          {proof ? (
            <span className="proof-result">
              {t(
                `Dés : ${proof.dice[0]} + ${proof.dice[1]}`,
                `Dice: ${proof.dice[0]} + ${proof.dice[1]}`,
              )}
            </span>
          ) : (
            t("Dés vérifiables · drand", "Verifiable dice · drand")
          )}
          <small data-verified={proof?.verified ?? false}>
            {proof?.verified && <Icon name="check" size={16} />}
            {!proof
              ? !commitment &&
                t(
                  "La preuve apparaîtra après le premier lancer.",
                  "The proof appears after the first roll.",
                )
              : proof.verified
                ? t(
                    "Signature vérifiée par le serveur",
                    "Signature verified by the server",
                  )
                : t(
                    "Source cryptographique serveur",
                    "Server cryptographic source",
                  )}
          </small>
        </p>
      </div>
      <p className="proof-note">
        {t(
          "Un signal public futur est choisi avant de connaître son résultat. Le serveur vérifie sa signature, puis transforme les octets en deux dés sans biais de modulo.",
          "A future public beacon round is chosen before its result is known. The server verifies the signature and derives two dice without modulo bias.",
        )}{" "}
        <a
          href="https://docs.drand.love/developer/clients/"
          target="_blank"
          rel="noreferrer"
        >
          {t("Comprendre drand", "About drand")}
        </a>
      </p>
      {commitment && (
        <dl className="proof-facts">
          <div>
            <dt>{t("Tour fixé", "Committed round")}</dt>
            <dd>
              {commitment.round ?? t("Crypto serveur", "Server randomness")}
            </dd>
          </div>
          <div>
            <dt>{t("Contexte", "Context")}</dt>
            <dd>{commitment.context}</dd>
          </div>
        </dl>
      )}
      {proof?.randomness && (
        <label className="proof-value">
          {t("Aléa public", "Public randomness")}
          <input
            className="input"
            readOnly
            value={proof.randomness}
            aria-label={t("Aléa public drand", "Public drand randomness")}
          />
        </label>
      )}
      {proof?.signature && (
        <label className="proof-value">
          Signature
          <input
            className="input"
            readOnly
            value={proof.signature}
            aria-label={t(
              "Signature du signal drand",
              "drand beacon signature",
            )}
          />
        </label>
      )}
      {proof && (
        <div className="proof-actions">
          <button
            type="button"
            className="button secondary"
            onClick={() =>
              void navigator.clipboard.writeText(JSON.stringify(proof, null, 2))
            }
          >
            <Icon name="copy" size={16} />
            {t("Copier la preuve", "Copy proof")}
          </button>
          <button
            type="button"
            className="button secondary"
            onClick={downloadProof}
          >
            {t("Télécharger la preuve", "Download proof")}
          </button>
        </div>
      )}
    </div>
  );
}
