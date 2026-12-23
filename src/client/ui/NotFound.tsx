import { useEffect } from "react";
import { useLocale } from "../i18n.js";
import Icon from "./Icon.js";
import LanguagePicker from "./LanguagePicker.js";
import roundabout from "./not-found/roundabout.webp";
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
      {/* The zero of 404 is a roundabout seen from above: its road draws the digit. */}
      <svg
        className="not-found-sign"
        viewBox="0 0 960 400"
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <clipPath id="not-found-zero">
            <circle cx="480" cy="196" r="156" />
          </clipPath>
        </defs>
        <text x="150" y="344">
          4
        </text>
        <text x="810" y="344">
          4
        </text>
        <circle className="not-found-lip" cx="480" cy="212" r="176" />
        <circle className="not-found-paper" cx="480" cy="196" r="176" />
        <image
          href={roundabout}
          x="322"
          y="38"
          width="316"
          height="316"
          clipPath="url(#not-found-zero)"
        />
        <circle className="not-found-rim" cx="480" cy="196" r="156" />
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
