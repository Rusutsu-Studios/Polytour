import { useEffect } from "react";
import { useLocale } from "../i18n.js";
import Icon from "./Icon.js";
import LanguagePicker from "./LanguagePicker.js";
import "./NotFound.css";

export default function NotFound() {
  const { t } = useLocale();
  const heading = t(
    "Vous avez pris un mauvais tournant",
    "You've taken a wrong turn",
  );
  useEffect(() => {
    document.title = `404 · ${heading} · Polytour`;
  }, [heading]);
  return (
    <main className="not-found sunburst">
      <nav aria-label={t("Langue", "Language")}>
        <LanguagePicker />
      </nav>
      {/* The zero of 404 is a roundabout, and the car cannot find its exit. */}
      <svg
        className="not-found-sign"
        viewBox="0 0 960 400"
        aria-hidden="true"
        focusable="false"
      >
        <text x="150" y="344">
          4
        </text>
        <text x="810" y="344">
          4
        </text>
        <circle className="not-found-lip" cx="480" cy="216" r="176" />
        <circle className="not-found-kerb" cx="480" cy="200" r="176" />
        <circle className="not-found-road" cx="480" cy="200" r="152" />
        <circle className="not-found-line" cx="480" cy="200" r="112" />
        <circle className="not-found-grass" cx="480" cy="200" r="72" />
        <path
          className="not-found-post"
          d="M472 236v-34h-32l-20-19 20-19h32v-22h16v22h32l20 19-20 19h-32v34z"
        />
        <g className="not-found-car">
          <g transform="translate(480 88) rotate(6)">
            <path
              className="not-found-wheels"
              d="M-32-25h17M15-25h17M-32 25h17M15 25h17"
            />
            <rect x="-45" y="-23" width="90" height="46" rx="16" />
            <rect
              className="not-found-roof"
              x="-20"
              y="-17"
              width="36"
              height="34"
              rx="9"
            />
            <path className="not-found-lamps" d="M41-13v6M41 7v6" />
          </g>
        </g>
      </svg>
      <div className="not-found-copy">
        <h1>{heading}</h1>
        <p>
          {t(
            "Cette page n’existe pas. Le plateau vous attend à l’accueil.",
            "This page doesn't exist. The board is waiting for you at home.",
          )}
        </p>
      </div>
      <a className="button primary not-found-home" href="/">
        {t("Retour à l’accueil", "Back home")}
        <Icon name="arrow" size={24} />
      </a>
    </main>
  );
}
