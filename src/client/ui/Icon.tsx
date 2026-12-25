import type { ReactNode } from "react";

/** A round hole in a filled shape: the second tone lies under it. */
const hole = (x: number, y: number, r: number) =>
  `M${x - r} ${y}a${r} ${r} 0 1 0 ${r * 2} 0 ${r} ${r} 0 1 0-${r * 2} 0z`;

/**
 * Drawn for Polytour on a 24 grid as flat pieces without an outline: a filled
 * shape in the text colour, and a smaller part in the second tone
 * (`--icon-tone`) beside it or showing through it.
 */
const ICONS = {
  dice: (
    <g transform="rotate(-9 12 12)">
      <path className="tone" d="M6 6h12v12H6z" />
      <path
        className="solid"
        d={`M7.6 3.6h8.8a4 4 0 0 1 4 4v8.8a4 4 0 0 1-4 4H7.6a4 4 0 0 1-4-4V7.6a4 4 0 0 1 4-4z${hole(8.4, 8.4, 2.5)}${hole(15.6, 8.4, 2.5)}${hole(8.4, 15.6, 2.5)}${hole(15.6, 15.6, 2.5)}`}
      />
    </g>
  ),
  buy: (
    <>
      <path d="M8.3 9.4V7a3.7 3.7 0 0 1 7.4 0v2.4" />
      <path className="tone" d="M8 11h8v8H8z" />
      <path
        className="solid"
        d={`M5 8.8h14l1.1 11.6H3.9z${hole(12, 14.7, 3.4)}`}
      />
    </>
  ),
  build: (
    <>
      <path className="tone" d="M9 14h6v6H9z" />
      <path
        className="solid"
        d="M12 3.6 2.8 11.4h2.6v9h4.3v-5.6h4.6v5.6h4.3v-9h2.6z"
      />
    </>
  ),
  sell: (
    <>
      <path className="tone" d="M13.5 5h5.5v5.5h-5.5z" />
      <path
        className="solid"
        d={`M13.2 3.6h7.2v7.2l-9 9a1.6 1.6 0 0 1-2.3 0l-4.9-4.9a1.6 1.6 0 0 1 0-2.3z${hole(16.3, 7.7, 2.4)}`}
      />
    </>
  ),
  arrow: <path className="bold" d="M4.4 12h14.2M12.8 5.8 19 12l-6.2 6.2" />,
  copy: (
    <>
      <path className="tone" d="M4 4h10.5v10.5H4z" />
      <path className="solid" d="M9.5 9.5H20V20H9.5z" />
    </>
  ),
  people: (
    <>
      <circle className="tone" cx="16.4" cy="8.4" r="2.9" />
      <path
        className="tone"
        d="M12.5 19.6h8.3c0-3.6-1.6-5.6-4.3-5.6-1.9 0-3.3 1-4 2.8z"
      />
      <circle className="solid" cx="8.8" cy="7.7" r="3.5" />
      <path
        className="solid"
        d="M3 19.9c0-3.8 2.2-5.9 5.8-5.9s5.8 2.1 5.8 5.9z"
      />
    </>
  ),
  flag: (
    <>
      <path
        className="tone"
        d="M6 4.8c4.6-2.4 8.4 2 13.8 0v8.8c-5.4 2-9.2-2.4-13.8 0z"
      />
      <path className="bold" d="M5 21V3.6" />
    </>
  ),
  trophy: (
    <>
      <path d="M7 5.6H3.6c0 3.4 1.4 5.2 4.2 5.6M17 5.6h3.4c0 3.4-1.4 5.2-4.2 5.6" />
      <path className="tone" d="M9 5h6v6H9z" />
      <path
        className="solid"
        d="M7.2 3.6h9.6v6a4.8 4.8 0 0 1-3.7 4.7v2.9h2.7v3H8.2v-3h2.7v-2.9a4.8 4.8 0 0 1-3.7-4.7zM12 5.4l-1 2.1-2.3.3 1.7 1.6-.5 2.3 2.1-1.1 2.1 1.1-.5-2.3 1.7-1.6-2.3-.3z"
      />
    </>
  ),
  check: <path className="bold" d="m4.6 12.8 5 5L19.4 7" />,
  close: <path className="bold" d="m6.2 6.2 11.6 11.6M17.8 6.2 6.2 17.8" />,
  minimize: <path className="bold" d="M5.4 17.4h13.2" />,
  bank: (
    <>
      <path
        className="tone"
        d="M5.4 11h2.4v6H5.4zM10.8 11h2.4v6h-2.4zM16.2 11h2.4v6h-2.4z"
      />
      <path
        className="solid"
        d="M12 3.4 20.6 8.2v1.2H3.4V8.2zM3.8 18.6h16.4v1.9H3.8z"
      />
    </>
  ),
  book: (
    <>
      <path
        className="tone"
        d="M13.6 7.2c2-1.2 4.3-1.8 7-1.8v12.4c-2.7 0-5 .5-7 1.6z"
      />
      <path
        className="solid"
        d="M10.4 7.2c-2-1.2-4.3-1.8-7-1.8v12.4c2.7 0 5 .5 7 1.6z"
      />
    </>
  ),
  globe: (
    <>
      <circle className="tone" cx="12" cy="12" r="8" />
      {[0, 180].map((turn) => (
        <path
          key={turn}
          className="flat"
          transform={`rotate(${turn} 12 12)`}
          d="M8.6 2.9A9.7 9.7 0 0 0 2.4 11h4.3c.1-3 .8-5.9 1.9-8.1zM12 2.3C10 4.2 8.7 7.3 8.6 11h6.8C15.3 7.3 14 4.2 12 2.3zM15.4 2.9A9.7 9.7 0 0 1 21.6 11h-4.3c-.1-3-.8-5.9-1.9-8.1z"
        />
      ))}
    </>
  ),
  journal: (
    <>
      <path d="M3 7.8h4M3 12h4M3 16.2h4" />
      <path className="tone" d="M9 6h9v8H9z" />
      <path
        className="solid"
        d="M7.2 3.4h11.6a1.4 1.4 0 0 1 1.4 1.4v14.4a1.4 1.4 0 0 1-1.4 1.4H7.2a1.4 1.4 0 0 1-1.4-1.4V4.8a1.4 1.4 0 0 1 1.4-1.4zM9 6.6v5.2h8V6.6z"
      />
    </>
  ),
  bolt: (
    <path className="solid" d="M13.6 3.4 5 13.4h5.8l-.9 7.2L18.6 10.2h-5.9z" />
  ),
  shield: (
    <>
      <path className="tone" d="M12 3.4v17.2c4.8-1.7 7.6-4.9 7.6-9.2V6z" />
      <path className="solid" d="M12 3.4v17.2c-4.8-1.7-7.6-4.9-7.6-9.2V6z" />
    </>
  ),
  settings: (
    <>
      <circle className="tone" cx="12" cy="12" r="4" />
      <path
        className="solid"
        d={`M10.3 2.7h3.4l.6 2.7 1.7.7 2.4-1.5 2.4 2.4-1.5 2.4.7 1.7 2.7.6v3.4l-2.7.6-.7 1.7 1.5 2.4-2.4 2.4-2.4-1.5-1.7.7-.6 2.7h-3.4l-.6-2.7-1.7-.7-2.4 1.5-2.4-2.4 1.5-2.4-.7-1.7-2.7-.6v-3.4l2.7-.6.7-1.7-1.5-2.4 2.4-2.4 2.4 1.5 1.7-.7z${hole(12, 13.4, 4.2)}`}
        transform="translate(1.3 .1) scale(.89)"
      />
    </>
  ),
  accessibility: (
    <>
      <circle className="tone" cx="12" cy="4.8" r="2" />
      <path
        className="bold"
        d="m4.8 9 7.2 1.6L19.2 9M12 10.8v3.8l-3.2 5.8M12 14.6l3.2 5.8"
      />
    </>
  ),
  pulse: <path className="bold" d="M2.6 12.6h4.2l2.8-7 4.6 13.2 2.8-6.2h4.4" />,
  sliders: (
    <>
      <path d="M5 3.2v17.6M12 3.2v17.6M19 3.2v17.6" />
      <circle className="tone" cx="5" cy="15.4" r="2.5" />
      <circle className="tone" cx="12" cy="8.2" r="2.5" />
      <circle className="tone" cx="19" cy="14" r="2.5" />
    </>
  ),
  search: (
    <>
      <circle className="tone" cx="10.2" cy="10.2" r="4" />
      <circle cx="10.2" cy="10.2" r="6.4" />
      <path className="bold" d="m15.8 15.8 4.6 4.6" />
    </>
  ),
  exit: (
    <>
      <path className="tone" d="M4.4 4h8.4v16H4.4z" />
      <path className="bold" d="M9.6 12h10.2M15.8 7.8 20 12l-4.2 4.2" />
    </>
  ),
  pause: (
    <path
      className="solid"
      d="M5.8 4.6h3.4v14.8H5.8zM14.8 4.6h3.4v14.8h-3.4z"
    />
  ),
  fullscreen: (
    <path
      className="bold"
      d="M8.8 3.6H3.6v5.2M15.2 3.6h5.2v5.2M3.6 15.2v5.2h5.2M20.4 15.2v5.2h-5.2"
    />
  ),
  graphics: (
    <>
      <path className="tone" d="M5.6 6h12.8v7.6H5.6z" />
      <path
        className="solid"
        d="M3.6 4h16.8v11.6h-6.6v3.2h2.8v1.6H7.4v-1.6h2.8v-3.2H3.6zM6 6.4v6.8h12V6.4z"
      />
    </>
  ),
  reset: (
    <path className="bold" d="M4 4.2v5.6h5.6M4.4 9.6A8.4 8.4 0 1 1 3.8 14.4" />
  ),
  // One colour only: at this size a pawn reads best as a plain silhouette.
  pawn: (
    <>
      <circle className="solid" cx="12" cy="6.4" r="4" />
      <path
        className="solid"
        d="M8.4 11.4h7.2v1.5h-1.5c.2 2.6 1 4.1 2.7 5.4h2.4v2.5H4.8v-2.5h2.4c1.7-1.3 2.5-2.8 2.7-5.4H8.4z"
      />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="7" />
      <path d="M12 2v3.4M12 18.6V22M2 12h3.4M18.6 12H22" />
      <circle className="tone" cx="12" cy="12" r="2.4" />
    </>
  ),
  lock: (
    <>
      <path d="M7.6 11V8a4.4 4.4 0 0 1 8.8 0v3" />
      <path className="tone" d="M9 13h6v6H9z" />
      <path
        className="solid"
        d={`M4.9 11h14.2v9.4H4.9z${hole(12, 15.7, 2.6)}`}
      />
    </>
  ),
  pin: (
    <>
      <circle className="tone" cx="12" cy="9.6" r="3" />
      <path
        className="solid"
        d={`M12 21s6.8-6 6.8-11.3a6.8 6.8 0 1 0-13.6 0C5.2 15 12 21 12 21z${hole(12, 9.6, 3.4)}`}
      />
    </>
  ),
  crown: (
    <>
      <path className="tone" d="M5.4 18.7h13.2v1.5H5.4z" />
      <path
        className="solid"
        d="m3.4 7.6 4.6 3.2L12 4.6l4 6.2 4.6-3.2-1.7 7.9H5.1z"
      />
    </>
  ),
  screen: (
    <>
      <path className="tone" d="M6.5 6.5h11v6.5h-11z" />
      <path
        className="solid"
        d="M4.8 4.4h14.4v10.8H4.8zM7.2 6.8v6h9.6v-6zM3 18.2h18v1.6H3z"
      />
    </>
  ),
  bot: (
    <>
      <path d="M12 7.6V4.2" />
      <circle className="tone" cx="12" cy="3.6" r="1.2" />
      <path className="tone" d="M7 11h10v5H7z" />
      <path
        className="solid"
        d={`M7.4 8h9.2a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H7.4a3 3 0 0 1-3-3v-6a3 3 0 0 1 3-3z${hole(8.8, 13.6, 2.4)}${hole(15.2, 13.6, 2.4)}`}
      />
    </>
  ),
  sound: (
    <>
      <path className="solid" d="M11 5v14l-4.2-3.6H3.6V8.6h3.2z" />
      <path d="M15.2 9a4.4 4.4 0 0 1 0 6M18.2 6a8.6 8.6 0 0 1 0 12" />
    </>
  ),
  music: (
    <>
      <path d="M8.4 17.4V6l10.8-2.4v11.2" />
      <ellipse className="solid" cx="6" cy="17.6" rx="2.6" ry="2.2" />
      <ellipse className="solid" cx="16.8" cy="15" rx="2.6" ry="2.2" />
    </>
  ),
  muted: (
    <>
      <path className="solid" d="M11 5v14l-4.2-3.6H3.6V8.6h3.2z" />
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
