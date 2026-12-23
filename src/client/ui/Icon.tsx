import type { ReactNode } from "react";

/**
 * Drawn for Polytour on a 24 grid as small toy pieces: a thick outline in the
 * text colour around a flat body in the second tone (`--icon-tone`).
 */
const ICONS = {
  dice: (
    <g transform="rotate(-9 12 12)">
      <rect
        className="tone"
        x="3.4"
        y="3.4"
        width="17.2"
        height="17.2"
        rx="5"
      />
      <path className="dot" d="M8.3 8.3h0M15.7 8.3h0M8.3 15.7h0M15.7 15.7h0" />
    </g>
  ),
  buy: (
    <>
      <path className="tone" d="M4.8 8.4h14.4l1.1 12.4H3.7z" />
      <path d="M8.4 11.4V7.2a3.6 3.6 0 0 1 7.2 0v4.2" />
    </>
  ),
  build: (
    <>
      <path className="tone" d="M5.4 10.4h13.2v10.2H5.4z" />
      <path className="solid" d="M2.8 11.6 12 3.6l9.2 8z" />
      <path className="solid" d="M10.6 15.2h2.8v5.4h-2.8z" />
    </>
  ),
  sell: (
    <>
      <path
        className="tone"
        d="M13 3.2h6.6c.7 0 1.2.5 1.2 1.2V11c0 .6-.2 1-.6 1.4l-7.8 7.8c-.8.8-2 .8-2.8 0l-5.8-5.8c-.8-.8-.8-2 0-2.8l7.8-7.8c.4-.4.8-.6 1.4-.6z"
      />
      <path className="dot" d="M16.2 7.8h0" />
    </>
  ),
  arrow: <path className="bold" d="M4.4 12h14.2M12.8 5.8 19 12l-6.2 6.2" />,
  copy: (
    <>
      <path d="M6.4 15.6H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8.6a2 2 0 0 1 2 2v1.2" />
      <rect
        className="tone"
        x="8.6"
        y="8.6"
        width="12.4"
        height="12.4"
        rx="2.6"
      />
    </>
  ),
  people: (
    <>
      <path d="M15.6 4.4a3.8 3.8 0 0 1 0 7.2M18 14.8c2 .9 3.2 2.9 3.2 5.8" />
      <circle className="tone" cx="9" cy="8" r="4.2" />
      <path
        className="tone"
        d="M2.6 20.6c0-4 2.6-6.4 6.4-6.4s6.4 2.4 6.4 6.4z"
      />
    </>
  ),
  flag: (
    <>
      <path
        className="tone"
        d="M5.2 4.4c4.6-2.4 8.8 2.2 14.6 0v9.4c-5.8 2.2-10-2.4-14.6 0z"
      />
      <path d="M5.2 21.4V3.2" />
    </>
  ),
  trophy: (
    <>
      <path d="M7 5.2H3.4c0 3.6 1.4 5.6 4.4 6M17 5.2h3.6c0 3.6-1.4 5.6-4.4 6" />
      <path className="tone" d="M7 3.2h10v6.2a5 5 0 0 1-10 0z" />
      <path d="M12 14.6v3" />
      <path className="solid" d="M8 17.8h8v3H8z" />
    </>
  ),
  check: <path className="bold" d="m4.6 12.8 5 5L19.4 7" />,
  close: <path className="bold" d="m6.2 6.2 11.6 11.6M17.8 6.2 6.2 17.8" />,
  minimize: <path className="bold" d="M5.4 17.4h13.2" />,
  bank: (
    <>
      <path d="M6.6 11.4v5.8M12 11.4v5.8M17.4 11.4v5.8" />
      <path className="tone" d="M12 3.2 21 8.6v2H3v-2z" />
      <path className="solid" d="M3.4 17.8h17.2v2.8H3.4z" />
    </>
  ),
  book: (
    <>
      <path
        className="tone"
        d="M12 6.4C9.6 4.8 6.6 4.2 3 4.4v13.8c3.6-.2 6.6.4 9 2 2.4-1.6 5.4-2.2 9-2V4.4c-3.6-.2-6.6.4-9 2z"
      />
      <path d="M12 6.4v13.4M6.4 8.8c.9 0 1.8.2 2.6.5M17.6 8.8c-.9 0-1.8.2-2.6.5" />
    </>
  ),
  globe: (
    <>
      <circle className="tone" cx="12" cy="12" r="9.2" />
      <path d="M2.8 12h18.4M12 2.8c-5 5.2-5 13.2 0 18.4 5-5.2 5-13.2 0-18.4z" />
    </>
  ),
  journal: (
    <>
      <rect
        className="tone"
        x="4.8"
        y="2.8"
        width="15.4"
        height="18.4"
        rx="2.8"
      />
      <path d="M12 8h4.2M12 12h4.2M9 2.8v18.4M2.8 7.6h3.4M2.8 12h3.4M2.8 16.4h3.4" />
    </>
  ),
  bolt: (
    <path className="tone" d="M13.6 2.8 4.4 13.6h6.2l-1 7.6 9.4-11h-6.4z" />
  ),
  shield: (
    <>
      <path
        className="tone"
        d="m12 2.6 8.4 2.8v6c0 4.8-3.2 8.2-8.4 10-5.2-1.8-8.4-5.2-8.4-10v-6z"
      />
      <path d="m8.2 12 2.8 2.8 4.8-5.4" />
    </>
  ),
  settings: (
    <>
      <path
        className="tone"
        d="M10.3 2.7h3.4l.6 2.7 1.7.7 2.4-1.5 2.4 2.4-1.5 2.4.7 1.7 2.7.6v3.4l-2.7.6-.7 1.7 1.5 2.4-2.4 2.4-2.4-1.5-1.7.7-.6 2.7h-3.4l-.6-2.7-1.7-.7-2.4 1.5-2.4-2.4 1.5-2.4-.7-1.7-2.7-.6v-3.4l2.7-.6.7-1.7-1.5-2.4 2.4-2.4 2.4 1.5 1.7-.7z"
        transform="translate(1.3 .55) scale(.89)"
      />
      <circle className="solid" cx="12" cy="12" r="2.2" />
    </>
  ),
  accessibility: (
    <>
      <circle className="tone" cx="12" cy="12" r="9.4" />
      <path className="dot" d="M12 7h0" />
      <path d="m7.2 10.2 4.8 1.2 4.8-1.2M12 11.4v3.2l-2.6 3.8M12 14.6l2.6 3.8" />
    </>
  ),
  pulse: <path className="bold" d="M2.6 12.6h4.2l2.8-7 4.6 13.2 2.8-6.2h4.4" />,
  sliders: (
    <>
      <path d="M5 3v18M12 3v18M19 3v18" />
      <circle className="tone" cx="5" cy="15.4" r="2.8" />
      <circle className="tone" cx="12" cy="8.2" r="2.8" />
      <circle className="tone" cx="19" cy="14" r="2.8" />
    </>
  ),
  search: (
    <>
      <path className="bold" d="m15.8 15.8 5 5" />
      <circle className="tone" cx="10.2" cy="10.2" r="6.8" />
    </>
  ),
  exit: (
    <>
      <path className="tone" d="M4 3.2h9.6v17.6H4z" />
      <path className="bold" d="M9.6 12h11M16.8 8l4 4-4 4" />
    </>
  ),
  pause: (
    <>
      <rect className="tone" x="4.8" y="3.8" width="5.4" height="16.4" rx="2" />
      <rect
        className="tone"
        x="13.8"
        y="3.8"
        width="5.4"
        height="16.4"
        rx="2"
      />
    </>
  ),
  fullscreen: (
    <path
      className="bold"
      d="M8.8 3.6H3.6v5.2M15.2 3.6h5.2v5.2M3.6 15.2v5.2h5.2M20.4 15.2v5.2h-5.2"
    />
  ),
  graphics: (
    <>
      <rect
        className="tone"
        x="2.6"
        y="3.4"
        width="18.8"
        height="13"
        rx="2.6"
      />
      <path d="M12 16.6v4M7.8 20.8h8.4M6.6 13l3.2-4 2.8 3 2-2.2 2.8 3.2" />
    </>
  ),
  reset: (
    <path className="bold" d="M4 4.2v5.6h5.6M4.4 9.6A8.4 8.4 0 1 1 3.8 14.4" />
  ),
  target: (
    <>
      <circle className="tone" cx="12" cy="12" r="7" />
      <path d="M12 1.8v5M12 17.2v5M1.8 12h5M17.2 12h5" />
      <circle className="solid" cx="12" cy="12" r="1.3" />
    </>
  ),
  lock: (
    <>
      <path d="M7.6 11V7.8a4.4 4.4 0 0 1 8.8 0V11" />
      <rect className="tone" x="4" y="10.6" width="16" height="10.6" rx="3" />
      <path d="M12 14.8v2.4" />
    </>
  ),
  pin: (
    <>
      <path
        className="tone"
        d="M12 21.6s7.4-6.2 7.4-12a7.4 7.4 0 1 0-14.8 0c0 5.8 7.4 12 7.4 12z"
      />
      <circle className="solid" cx="12" cy="9.6" r="1.9" />
    </>
  ),
  crown: (
    <>
      <path
        className="tone"
        d="m3 7.2 4.8 3.6L12 4.2l4.2 6.6L21 7.2l-1.8 12.2H4.8z"
      />
      <path d="M5.6 15.4h12.8" />
    </>
  ),
  screen: (
    <>
      <rect
        className="tone"
        x="4.2"
        y="3.8"
        width="15.6"
        height="11.2"
        rx="2"
      />
      <path className="solid" d="M2.4 18.4h19.2v1.8H2.4z" />
    </>
  ),
  bot: (
    <>
      <path d="M12 7.2V3.4" />
      <rect
        className="tone"
        x="3.8"
        y="7.2"
        width="16.4"
        height="13.2"
        rx="4"
      />
      <path className="dot" d="M8.8 12.6h0M15.2 12.6h0M12 3h0" />
      <path d="M9.6 16.6h4.8" />
    </>
  ),
  sound: (
    <>
      <path className="tone" d="M11.4 4.2v15.6l-4.8-4H3v-7.6h3.6z" />
      <path d="M15.2 9a4.4 4.4 0 0 1 0 6M18.2 6a8.6 8.6 0 0 1 0 12" />
    </>
  ),
  music: (
    <>
      <path d="M8.6 17.4V5.6l11-2.4v11.6" />
      <ellipse className="tone" cx="6" cy="17.6" rx="3.2" ry="2.8" />
      <ellipse className="tone" cx="17" cy="15" rx="3.2" ry="2.8" />
    </>
  ),
  muted: (
    <>
      <path className="tone" d="M11.4 4.2v15.6l-4.8-4H3v-7.6h3.6z" />
      <path d="m15.6 9.4 5.4 5.2M21 9.4l-5.4 5.2" />
    </>
  ),
  plus: <path className="bold" d="M12 4.8v14.4M4.8 12h14.4" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof ICONS;

export default function Icon({
  name,
  size = 20,
}: {
  name: IconName;
  size?: number;
}) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      data-icon={name}
    >
      {ICONS[name]}
    </svg>
  );
}
