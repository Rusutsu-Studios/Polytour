type IconName =
  | "dice"
  | "buy"
  | "build"
  | "sell"
  | "arrow"
  | "copy"
  | "people"
  | "flag"
  | "trophy"
  | "check"
  | "close"
  | "minimize"
  | "bank"
  | "book"
  | "globe"
  | "journal"
  | "shield"
  | "settings"
  | "accessibility"
  | "pulse"
  | "sliders"
  | "search"
  | "exit"
  | "pause"
  | "fullscreen"
  | "graphics"
  | "reset"
  | "target"
  | "lock"
  | "pin"
  | "crown"
  | "screen"
  | "bot"
  | "sound"
  | "muted";
const paths: Record<IconName, string> = {
  dice: "M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM7 7h.01M17 7h.01M12 12h.01M7 17h.01M17 17h.01",
  buy: "M3 3h2l3 12h11l3-9H6m3 13h.01M18 19h.01",
  build: "m3 10 9-7 9 7M5 9v12h14V9m-10 12v-7h6v7",
  sell: "m20 13-7 7L3 10V3h7l10 10ZM7 7h.01",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  copy: "M9 9h11v12H9V9ZM5 15H3V3h12v2",
  people:
    "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.87M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm8-7a4 4 0 0 1 0 7.75",
  flag: "M5 22V3m0 0c4-4 10 4 15 0v10c-5 4-11-4-15 0",
  trophy:
    "M8 3h8v6a4 4 0 0 1-8 0V3ZM8 5H3v2a4 4 0 0 0 5 4m8-6h5v2a4 4 0 0 1-5 4M12 13v6m-4 2h8m-6-2h4",
  check: "m5 12 4 4L19 6",
  minimize: "M5 17h14",
  bank: "m3 8 9-5 9 5H3Zm2 3v7m5-7v7m4-7v7m5-7v7M3 21h18M2 18h20",
  close: "m6 6 12 12M18 6 6 18",
  book: "M12 5v16M3 3h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5v16h-5a4 4 0 0 0-4 2 4 4 0 0 0-4-2H3V3Z",
  globe:
    "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM2 12h20M12 2a18 18 0 0 1 0 20 18 18 0 0 1 0-20Z",
  journal: "M4 3h14a2 2 0 0 1 2 2v16H6a2 2 0 0 1-2-2V3Zm0 14h16M8 7h8M8 11h6",
  shield: "m12 2 9 4v6c0 5-9 10-9 10S3 17 3 12V6l9-4Zm-5 10 3 3 7-7",
  settings:
    "M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7ZM10 2h4v3l2 1 2-2 2 2-2 2 1 2h3v4h-3l-1 2 2 2-2 2-2-2-2 1v3h-4v-3l-2-1-2 2-2-2 2-2-1-2H2v-4h3l1-2-2-2 2-2 2 2 2-1V2Z",
  accessibility:
    "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM12 7h.01M7 10l5 1 5-1m-5 1v3m0 0-2.5 4.5M12 14l2.5 4.5",
  pulse: "M2 12h5l3-8 4 16 3-8h5",
  sliders:
    "M4 3v5m0 4v9M12 3v9m0 4v5M20 3v2m0 4v12M1 8h6v4H1V8Zm8 4h6v4H9v-4Zm8-7h6v4h-6V5Z",
  search: "M21 21l-5-5m-6 2a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z",
  exit: "M9 3H3v18h6m-2-9h14m-5-5 5 5-5 5",
  pause: "M8 5v14M16 5v14",
  fullscreen: "M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5",
  graphics:
    "M4 3h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm4 18h8m-4-4v4",
  reset: "M3 4v6h6M3 10a9 9 0 1 1 2.6 8.4M12 8v4l3 2",
  target:
    "M12 2v4m0 12v4M2 12h4m12 0h4M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM12 12h.01",
  lock: "M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5V11Zm7 4v2",
  pin: "M12 22s7-6.4 7-12a7 7 0 1 0-14 0c0 5.6 7 12 7 12Zm0-9a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
  crown: "M4 18h16M4 7l4 4 4-6 4 6 4-4-1.5 11h-13L4 7Z",
  screen: "M3 4h18v12H3V4Zm5 17h8m-4-5v5",
  bot: "M12 3v4M6 7h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Zm3 5h.01M15 12h.01M9 16h6",
  sound: "M11 5 6 9H3v6h3l5 4V5Zm4 4.5a3.5 3.5 0 0 1 0 5m3-8a8 8 0 0 1 0 11",
  muted: "M11 5 6 9H3v6h3l5 4V5Zm5 4.5 5 5m0-5-5 5",
};
export default function Icon({
  name,
  size = 20,
}: {
  name: IconName;
  size?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      data-icon={name}
    >
      <path d={paths[name]} />
    </svg>
  );
}
