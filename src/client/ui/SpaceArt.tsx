import type { CSSProperties, ReactNode } from "react";
import { Box, Lot, onLeft, onRight, Palm, points, spot } from "./iso.js";
import "./iso.css";
import "./SpaceArt.css";

/** Every space without an owner, and the three ways off the island. */
export type SpaceArtKind =
  | "start"
  | "island"
  | "championship"
  | "world-tour"
  | "chance"
  | "tax"
  | "roll"
  | "ferry"
  | "escape";

function at(a: number, b: number, z = 0) {
  return `translate(${spot([a, b, z]).join(" ")})`;
}

const TOYS: Record<SpaceArtKind, { accent: string; toy: ReactNode }> = {
  start: {
    accent: "#2fae5c",
    toy: (
      <Lot ground="paving">
        {[0, 1, 2, 3, 4, 5].map((step) =>
          [0, 1].map((row) => (
            <polygon
              key={`${step}-${row}`}
              className="space-check"
              data-dark={(step + row) % 2 === 0}
              points={points(
                [-55 + step * 18.4, 37 + row * 9, 0],
                [-36.6 + step * 18.4, 37 + row * 9, 0],
                [-36.6 + step * 18.4, 46 + row * 9, 0],
                [-55 + step * 18.4, 46 + row * 9, 0],
              )}
            />
          )),
        )}
        {/* Play leaves the Start corner to the left. */}
        <g transform="translate(244 6) scale(-1 1)">
          <polygon
            className="iso-leaf space-arrow-side"
            points={points(
              [-15, 24, 0],
              [15, 24, 0],
              [15, 24, 12],
              [-15, 24, 12],
            )}
          />
          <polygon
            className="iso-leaf space-arrow-side"
            points={points(
              [15, 24, 0],
              [15, -8, 0],
              [15, -8, 12],
              [15, 24, 12],
            )}
          />
          <polygon
            className="iso-leaf space-arrow-side"
            points={points(
              [-36, -8, 0],
              [36, -8, 0],
              [36, -8, 12],
              [-36, -8, 12],
            )}
          />
          <polygon
            className="iso-leaf space-arrow-side"
            points={points(
              [36, -8, 0],
              [0, -50, 0],
              [0, -50, 12],
              [36, -8, 12],
            )}
          />
          <polygon
            className="iso-leaf"
            points={points(
              [-15, 24, 12],
              [15, 24, 12],
              [15, -8, 12],
              [36, -8, 12],
              [0, -50, 12],
              [-36, -8, 12],
              [-15, -8, 12],
            )}
          />
        </g>
        <g transform={at(28, -24)}>
          <Coins />
        </g>
      </Lot>
    ),
  },
  island: {
    accent: "#2f97cf",
    toy: (
      <Lot ground="sea">
        <path
          className="iso-path"
          d={`M${spot([40, -30, 0])}q-10-5-17-1t-15-2M${spot([-46, 10, 0])}q10 4 15 1M${spot([44, 24, 0])}q-10-5-17-1`}
        />
        <ellipse className="iso-sand" cx="112" cy="140" rx="66" ry="33" />
        <Palm a={-12} b={-6} size={1.75} />
        <g transform={at(18, 8)}>
          <path className="iso-line" d="M0 0-3-34" />
          <path
            className="space-sunshade"
            d="M-26-22C-22-42 2-50 16-38c8 6 12 14 11 22-16-10-34-14-53-6z"
          />
        </g>
        <g transform={at(-14, 44)}>
          <path className="iso-wood" d="M-26-6h44l8 12h-44z" />
          <path className="iso-line" d="M-10-6l8 12M4-6l8 12" />
        </g>
      </Lot>
    ),
  },
  championship: {
    accent: "#ff4f8b",
    toy: (
      <Lot>
        <polygon
          className="iso-path"
          points={points(
            [-42, -42, 0],
            [42, -42, 0],
            [42, 42, 0],
            [-42, 42, 0],
          )}
        />
        <Box a={-22} b={-22} w={44} d={44} h={18} tone="violet" />
        <g transform={at(0, 0, 18)}>
          <path
            className="iso-line space-handle"
            d="M-26-86c-26-4-28 34 4 38M26-86c26-4 28 34-4 38"
          />
          <path className="iso-gold-shade" d="M-8-34H8l6 28h-28z" />
          <path className="iso-gold" d="M-20-8h40v10h-40z" />
          <path
            className="iso-gold"
            d="M-32-94h64c2 34-8 58-32 62-24-4-34-28-32-62z"
          />
          <path className="iso-shine" d="M-20-84c0 16 3 27 9 34" />
          <path
            className="iso-white space-star"
            d="m2-82 4.6 9.4 10.4 1.4-7.6 7.2 1.8 10.4L2-58.6l-9.2 5 1.8-10.4-7.6-7.2 10.4-1.4z"
          />
        </g>
      </Lot>
    ),
  },
  "world-tour": {
    accent: "#6b4de6",
    toy: (
      <Lot ground="tarmac">
        <path
          className="iso-path space-runway"
          d={`M${spot([-50, 0, 0])}L${spot([50, 0, 0])}`}
        />
        <g transform="translate(120 96) rotate(-20)">
          <path className="space-plane-tail" d="M-66-6-88-44h20l28 34z" />
          <path className="space-wing" d="M-6-8-32-58h18l40 48z" />
          <path
            className="iso-white"
            d="M-84-2c-4-10 6-16 18-16H50C76-18 96-8 96 2S76 20 50 20h-104c-16 0-26-10-30-22z"
          />
          <path
            className="space-belly"
            d="M-79 6H94C90 14 74 20 50 20h-104c-12 0-20-6-25-14z"
          />
          <path className="iso-glass" d="M64-13c12 2 20 6 25 10H68z" />
          <path
            className="space-ports"
            d="M-42-5h0M-22-5h0M-2-5h0M18-5h0M38-5h0"
          />
          <path className="space-wing" d="M10 6-26 62h20L48 8z" />
        </g>
      </Lot>
    ),
  },
  chance: {
    accent: "#ff4f8b",
    toy: (
      <Lot ground="paving">
        <g transform="translate(88 112) rotate(-14)">
          <rect
            className="space-card-back"
            x="-34"
            y="-60"
            width="68"
            height="94"
            rx="11"
          />
        </g>
        <g transform="translate(142 100) rotate(8)">
          <rect
            className="iso-gold"
            x="-39"
            y="-70"
            width="78"
            height="108"
            rx="12"
          />
          <text className="space-mark" y="18" textAnchor="middle">
            ?
          </text>
        </g>
      </Lot>
    ),
  },
  tax: {
    accent: "#e8352e",
    toy: (
      <Lot ground="paving">
        <Box a={-40} b={-34} w={76} d={70} h={9} tone="violet" />
        <Box a={-28} b={-24} z={9} w={54} d={50} h={44} />
        {[-26, -10, 6, 20].map((a) => (
          <polygon
            key={a}
            className="iso-gold"
            points={onLeft(26, a, 9, 5, 44)}
          />
        ))}
        <polygon className="iso-door" points={onRight(26, 8, 9, 16, 28)} />
        <Box a={-34} b={-30} z={53} w={66} d={62} h={8} />
        <polygon
          className="iso-violet"
          points={points([-34, 32, 61], [32, 32, 61], [-1, 32, 92])}
        />
        <polygon
          className="iso-violet-shade"
          points={points(
            [32, 32, 61],
            [32, -30, 61],
            [-1, -30, 92],
            [-1, 32, 92],
          )}
        />
        <g transform={at(44, 40)}>
          <Coins />
        </g>
      </Lot>
    ),
  },
  roll: {
    accent: "#ffffff",
    toy: (
      <g transform="translate(120 122)">
        <g transform="translate(-42 18) rotate(-13)">
          <rect
            className="iso-white"
            x="-40"
            y="-40"
            width="80"
            height="80"
            rx="20"
          />
          <path
            className="space-pips"
            d="M-18-18h0M18-18h0M0 0h0M-18 18h0M18 18h0"
          />
        </g>
        <g transform="translate(46-28) rotate(16)">
          <rect
            className="iso-white"
            x="-37"
            y="-37"
            width="74"
            height="74"
            rx="19"
          />
          <path className="space-pips" data-pair d="M-15-15h0M0 0h0M15 15h0" />
        </g>
      </g>
    ),
  },
  ferry: {
    accent: "#2f97cf",
    toy: (
      <g transform="translate(120 128)">
        <path
          className="space-smoke"
          d="M22-86c10-14 28-8 26 4 14 2 14 18 0 18H30"
        />
        <path className="iso-roof space-funnel" d="M6-72h24v32H6z" />
        <path className="iso-white" d="M-52-44H58l12 34H-60z" />
        <path
          className="iso-glass"
          d="M-40-34h18v14h-18zM-10-34H8v14h-18zM20-34h18v14H20z"
        />
        <path
          className="space-hull"
          d="M-92-10H96C90 24 70 44 44 44h-92C-74 44-88 22-92-10z"
        />
        <path className="iso-shine" d="M-74 4H60" />
        <path
          className="space-waves"
          d="M-112 38c14-12 26-12 40 0s26 12 40 0 26-12 40 0 26 12 40 0 26-12 40 0 14 8 24 4v28h-224z"
        />
      </g>
    ),
  },
  escape: {
    accent: "#ffc928",
    toy: (
      <g transform="translate(120 124) rotate(-24)">
        <path
          className="iso-gold"
          d="M-96 0a40 40 0 0 1 78-12H92v24H78v20H58V12H40v14H20V12h-38A40 40 0 0 1-96 0z"
        />
        <circle className="iso-white" cx="-58" r="15" />
        <path className="iso-shine" d="M-82-10c4-9 10-14 19-16M-6-4h60" />
      </g>
    ),
  },
};

function Coins() {
  return (
    <>
      {[0, -10, -20].map((y) => (
        <g key={y} transform={`translate(0 ${y})`}>
          <path className="iso-gold-shade" d="M-19-8v9c0 12 38 12 38 0v-9z" />
          <ellipse className="iso-gold" cy="-8" rx="19" ry="9.5" />
        </g>
      ))}
    </>
  );
}

/** The colour of a space's own base, for what frames its drawing. */
export function spaceAccent(kind: SpaceArtKind): string {
  return TOYS[kind].accent;
}

export default function SpaceArt({
  kind,
  className = "",
}: {
  kind: SpaceArtKind;
  className?: string;
}) {
  const { accent, toy } = TOYS[kind];
  return (
    <svg
      className={`space-art ${className}`}
      viewBox={kind === "tax" ? "6 0 228 218" : "6 14 228 204"}
      style={{ "--accent": accent, "--roof": "#e8352e" } as CSSProperties}
      aria-hidden="true"
      focusable="false"
      data-space-art={kind}
    >
      {toy}
    </svg>
  );
}
