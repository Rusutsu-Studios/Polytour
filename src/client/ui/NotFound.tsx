import { type CSSProperties, useEffect } from "react";
import { useLocale } from "../i18n.js";
import Brand from "./Brand.js";
import {
  at,
  Box,
  Car,
  Flag,
  House,
  OnGround,
  OnWall,
  Palm,
  Poly,
  SHADE,
  Slab,
  Tree,
} from "./iso-kit.js";
import LanguagePicker from "./LanguagePicker.js";
import "./NotFound.css";

/** A piece of the board on the water, whose road stops at the edge. */
function DeadEnd() {
  const edge = 5;
  return (
    <svg
      className="not-found-scene"
      viewBox="-262 -178 524 356"
      aria-hidden="true"
      focusable="false"
    >
      <Poly
        points={[
          at(-edge, -edge, -50),
          at(edge, -edge, -50),
          at(edge, edge, -50),
          at(-edge, edge, -50),
        ]}
        fill="rgb(21 25 30 / 9%)"
      />
      <Box
        x={-edge}
        y={-edge}
        w={2 * edge}
        d={2 * edge}
        z={-26}
        h={20}
        faces={["#fff", "#9b8d9c", "#77697b"]}
      />
      <Box
        x={-edge}
        y={-edge}
        w={2 * edge}
        d={2 * edge}
        z={-6}
        h={6}
        faces={["#fff", "#e8edf0", "#cbd5db"]}
      />
      <Slab x={-4.8} y={-4.8} w={9.6} d={9.6} fill="#b9d692" />
      <Slab x={-edge} y={-1.25} w={2 * edge} d={2.5} fill="#7c8890" />
      <Slab x={-edge} y={-1.1} w={2 * edge} d={0.1} fill="#fff" />
      <Slab x={-edge} y={1} w={2 * edge} d={0.1} fill="#fff" />
      {[-4.6, -3, -1.4, 0.2, 1.8].map((x) => (
        <Slab key={x} x={x} y={-0.06} w={0.8} d={0.12} fill="#fff" />
      ))}
      <Tree x={-4.1} y={-3.9} s={1.2} />
      <Tree x={-1.6} y={-3.9} s={0.95} />
      <g style={{ "--owner": "#8151b5" } as CSSProperties}>
        <House x={-4.2} y={-3.3} s={1.15} />
      </g>
      <g style={{ "--owner": "#236cce" } as CSSProperties}>
        <House x={0.2} y={-3.9} s={1.15} />
        <Flag x={3.1} y={-3.4} />
      </g>
      {/* The barrier across the end of the road. */}
      <OnGround>
        <rect x="4.45" y="-1.2" width=".5" height="2.6" fill={SHADE} />
      </OnGround>
      <Box
        x={4.3}
        y={-1.12}
        w={0.14}
        d={0.14}
        h={26}
        faces={["#fff", "#dbe3e9", "#b9c4cb"]}
      />
      <Box
        x={4.3}
        y={0.98}
        w={0.14}
        d={0.14}
        h={26}
        faces={["#fff", "#dbe3e9", "#b9c4cb"]}
      />
      <Box
        x={4.3}
        y={-1.2}
        w={0.14}
        d={2.4}
        z={14}
        h={15}
        faces={["#fff", "#f3f6f7", "#fff"]}
      />
      <OnWall wall="right" x={4.44} y={1.2} z={29}>
        <path
          d="M0 0h10L4 15H0ZM18 0h10l-6 15H12ZM36 0h10l-6 15H30ZM54 0h3.6v5l-4 10H48Z"
          fill="#d5462f"
        />
      </OnWall>
      <g className="not-found-car">
        <Car x={1.9} y={0.02} s={1.24} color="#e8a63a" />
      </g>
      <Tree x={-3.9} y={3.2} s={1.2} />
      <Tree x={0.6} y={4.3} s={0.9} />
      <Palm x={3.4} y={3.3} s={1.1} />
      <g transform="translate(-78 58)">
        <ellipse cx="9" rx="26" ry="7" fill={SHADE} />
        <path d="M0 0v-62" stroke="#8d6b4c" strokeWidth="6" />
        <path
          d="M-40-84h76l16 17-16 17h-76Z"
          fill="#d6dee3"
          transform="translate(2 4)"
        />
        <path d="M-40-84h76l16 17-16 17h-76Z" fill="#fff" />
        <text
          x="2"
          y="-57.5"
          textAnchor="middle"
          fontSize="27"
          fontWeight="800"
          fill="#15191e"
        >
          404
        </text>
      </g>
    </svg>
  );
}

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
    <main className="not-found water">
      <nav aria-label={t("Langue", "Language")}>
        <LanguagePicker />
      </nav>
      <div className="not-found-panel">
        <Brand />
        <div>
          <h1>{heading}</h1>
          <p>
            {t("Cette page n’existe pas.", "This page doesn’t exist.")} <br />
            {t(
              "Le plateau vous attend à l’accueil.",
              "The board is waiting for you at home.",
            )}
          </p>
          <a className="button primary" href="/">
            {t("Retour à l’accueil", "Back home")}
          </a>
        </div>
      </div>
      <DeadEnd />
    </main>
  );
}
