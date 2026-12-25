import { type ReactNode, useEffect, useRef, useState } from "react";
import { translate as t } from "../../i18n.js";
import ActionButton from "../ActionButton.js";
import Icon from "../Icon.js";
import PlayerCrew from "../PlayerCrew.js";
import {
  CODE_LENGTH,
  CODE_ROWS,
  codeFrom,
  typeInCode,
} from "./room-code-pad.js";
import "./TvEntry.css";

/**
 * `/tv`: a television opens a new room, or shows one that exists. Four arrows
 * and OK are enough for all of it, and a keyboard types the code straight away.
 */
export default function TvEntry({
  code,
  onCode,
  onNew,
  onShow,
  loading,
  newError,
  showError,
  streamer,
  children,
}: {
  code: string;
  onCode: (code: string) => void;
  onNew: () => void;
  onShow: () => void;
  loading: boolean;
  newError: string | null;
  showError: string | null;
  /** The code being typed stays off the picture. */
  streamer: boolean;
  /** The board preview. */
  children: ReactNode;
}) {
  // An address can already name the room: only OK is left to press.
  const [typing, setTyping] = useState(code !== "");
  // What the last answer was about: another code deserves another try.
  const [tried, setTried] = useState<string | null>(null);
  const complete = code.length === CODE_LENGTH;
  const error = code === tried ? showError : null;
  const first = useRef<HTMLButtonElement>(null);
  const show = useRef<HTMLButtonElement>(null);
  // Each page starts with one button lit up, and a full code leads to its own.
  useEffect(() => {
    (typing && complete ? show : first).current?.focus();
  }, [typing, complete]);
  function type(next: string) {
    setTyping(true);
    onCode(next);
  }
  function choose() {
    setTyping(false);
    onCode("");
  }
  const latest = useRef({ code, type, choose, typing, loading });
  latest.current = { code, type, choose, typing, loading };
  useEffect(() => {
    // The settings and the help open over this page, with their own keys.
    const busy = () =>
      latest.current.loading || document.querySelector("dialog[open]") !== null;
    const pressed = (event: KeyboardEvent) => {
      const now = latest.current;
      if (event.ctrlKey || event.metaKey || event.altKey || busy()) return;
      if (event.key === "Escape" && now.typing) return now.choose();
      const next = typeInCode(now.code, event.key);
      if (next !== now.code) now.type(next);
    };
    const pasted = (event: ClipboardEvent) => {
      const next = codeFrom(event.clipboardData?.getData("text") ?? "");
      if (next && !busy()) latest.current.type(next);
    };
    window.addEventListener("keydown", pressed);
    window.addEventListener("paste", pasted);
    return () => {
      window.removeEventListener("keydown", pressed);
      window.removeEventListener("paste", pasted);
    };
  }, []);
  return (
    <section className="tv-page tv-entry">
      <div className="tv-panel">
        {typing ? (
          <div className="tv-code">
            <h1>{t("Quel est le code ?", "What is the code?")}</h1>
            <p id="tv-code-help">
              {t(
                "Le chef de salle le voit dans son salon.",
                "The room leader sees it in the lobby.",
              )}
            </p>
            <output
              className="tv-code-slots"
              aria-label={t("Code de la salle", "Room code")}
            >
              {Array.from({ length: CODE_LENGTH }, (_, index) => (
                <span
                  // biome-ignore lint/suspicious/noArrayIndexKey: the slots never change places.
                  key={index}
                  data-next={index === code.length || undefined}
                >
                  {code[index] && (streamer ? "•" : code[index])}
                </span>
              ))}
            </output>
            <fieldset
              className="tv-code-keys"
              aria-label={t("Clavier", "Keyboard")}
            >
              {CODE_ROWS.flatMap((row) => [...row]).map((key, index) => (
                <button
                  key={key}
                  ref={index === 0 ? first : undefined}
                  type="button"
                  className="toy-button"
                  disabled={loading || complete}
                  onClick={() => type(typeInCode(code, key))}
                >
                  {key}
                </button>
              ))}
            </fieldset>
            {error && (
              <p className="error-message" role="alert">
                {error}
              </p>
            )}
            <div className="tv-code-actions">
              <button
                type="button"
                className="button"
                disabled={loading}
                onClick={choose}
              >
                {t("Retour", "Back")}
              </button>
              <button
                type="button"
                className="button"
                disabled={loading || code === ""}
                onClick={() => type(typeInCode(code, "Backspace"))}
              >
                {t("Effacer", "Erase")}
              </button>
              <ActionButton
                ref={show}
                type="button"
                className="button primary"
                disabled={!complete}
                waiting={loading}
                disabledReason={t(
                  "Le code contient six lettres ou chiffres.",
                  "The code has six letters or digits.",
                )}
                onClick={() => {
                  setTried(code);
                  onShow();
                }}
              >
                {t("Afficher", "Show")}
              </ActionButton>
            </div>
          </div>
        ) : (
          <div className="tv-choices">
            <h1>
              {t(
                "Le plateau sur la télé, les réponses sur le téléphone.",
                "The board on the TV, the answers on the phone.",
              )}
            </h1>
            <div className="tv-choice-main">
              <PlayerCrew />
              <ActionButton
                ref={first}
                type="button"
                className="tv-choice button primary welcome-play"
                data-tv-first
                disabled={loading}
                onClick={onNew}
              >
                {loading ? (
                  <span className="spinner" />
                ) : (
                  <Icon name="dice" size={64} />
                )}
                <span>
                  <strong>
                    {loading
                      ? t("Ouverture…", "Opening…")
                      : t("Nouvelle partie", "New game")}
                  </strong>
                  <small>
                    {t(
                      "Vos amis scannent un code pour s’asseoir.",
                      "Your friends scan a code to sit down.",
                    )}
                  </small>
                </span>
              </ActionButton>
            </div>
            {newError && (
              <p className="error-message" role="alert">
                {newError}
              </p>
            )}
            <button
              type="button"
              className="tv-choice button"
              disabled={loading}
              onClick={() => type("")}
            >
              <Icon name="tv" size={52} />
              <span>
                <strong>{t("Afficher une salle", "Show a room")}</strong>
                <small>
                  {t(
                    "Vous avez déjà un code de six caractères.",
                    "You already have a six-character code.",
                  )}
                </small>
              </span>
            </button>
          </div>
        )}
      </div>
      <div className="tv-world" aria-hidden="true" inert>
        {children}
      </div>
    </section>
  );
}
