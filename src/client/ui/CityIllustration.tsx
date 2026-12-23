import {
  Component,
  type ComponentType,
  type CSSProperties,
  lazy,
  type ReactNode,
  Suspense,
} from "react";
import type { BuildLevel } from "../../shared/board/types.js";
import type { HotelCity } from "../scene/hotels/cities.js";
import type { HotelImageProps } from "../scene/hotels/HotelImage.js";

import { Lot, onLeft, onRight, Palm, points, spot, Tree } from "./iso.js";
import "./iso.css";

// Lazy: these pictures are drawn from the 3D models, and three.js must stay out
// of the lobby.
let loaded: ComponentType<HotelImageProps> | null = null;
const load = async () => {
  const file = await import("../scene/hotels/HotelImage.js");
  loaded = file.default;
  return file;
};
const LazyImage = lazy(load);

/** Fetches what draws the buildings, so that the first card shows them at once. */
export function preloadBuildings() {
  // Without the file, every card keeps its own drawing.
  load().catch(() => {});
}

class PictureBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/**
 * A building as it stands on the board. The drawing given as children takes its
 * place while it loads, and for good when it cannot: a tab left open across an
 * update no longer finds the file.
 */
function BoardBuilding({
  children,
  ...image
}: HotelImageProps & { children: ReactNode }) {
  const HotelImage = loaded ?? LazyImage;
  return (
    <PictureBoundary fallback={children}>
      <Suspense fallback={children}>
        <HotelImage {...image} />
      </Suspense>
    </PictureBoundary>
  );
}

/** A gabled house: its ridge follows `a`, its gable faces the lower right. */
function House({ a, b, size = 1 }: { a: number; b: number; size?: number }) {
  const w = 38 * size;
  const d = 32 * size;
  const h = 24 * size;
  const ridge = 46 * size;
  const eave = 4 * size;
  const [a1, b1, middle] = [a + w, b + d, b + d / 2];
  return (
    <>
      <polygon
        className="iso-wall"
        points={points([a, b1, 0], [a1, b1, 0], [a1, b1, h], [a, b1, h])}
      />
      <polygon
        className="iso-wall-shade"
        points={points(
          [a1, b1, 0],
          [a1, b, 0],
          [a1, b, h],
          [a1, middle, ridge],
          [a1, b1, h],
        )}
      />
      <polygon
        className="iso-roof"
        points={points(
          [a - eave, b1 + eave, h - eave],
          [a1, b1 + eave, h - eave],
          [a1, middle, ridge],
          [a - eave, middle, ridge],
        )}
      />
      <polygon
        className="iso-roof-shade"
        points={points(
          [a1 + 1, b1 + eave, h - eave],
          [a1 + 1, middle, ridge],
          [a1 + 1, b - eave, h - eave],
          [a1 + 1, b - eave, h - eave * 3.4],
          [a1 + 1, middle, ridge - eave * 2.6],
          [a1 + 1, b1 + eave, h - eave * 3.4],
        )}
      />
      <polygon
        className="iso-glass"
        points={onLeft(b1, a + 5 * size, 7 * size, 10 * size, 10 * size)}
      />
      <polygon
        className="iso-glass"
        points={onLeft(b1, a + 22 * size, 7 * size, 10 * size, 10 * size)}
      />
      <polygon
        className="iso-door"
        points={onRight(a1, b1 - 10 * size, 0, 12 * size, 18 * size)}
      />
    </>
  );
}

/** A tower of three floors; the real Hotel arrives with the 3D models. */
function Tower() {
  const [a, b, w, d, h] = [-24, -24, 46, 46, 74];
  return (
    <>
      <polygon
        className="iso-wall"
        points={points(
          [a, b + d, 0],
          [a + w, b + d, 0],
          [a + w, b + d, h],
          [a, b + d, h],
        )}
      />
      <polygon
        className="iso-wall-shade"
        points={points(
          [a + w, b + d, 0],
          [a + w, b, 0],
          [a + w, b, h],
          [a + w, b + d, h],
        )}
      />
      <polygon
        className="iso-roof"
        points={points(
          [a, b, h],
          [a + w, b, h],
          [a + w, b + d, h],
          [a, b + d, h],
        )}
      />
      {[10, 32, 54].map((z) => (
        <g key={z}>
          {[5, 18, 31].map((offset) => (
            <polygon
              key={offset}
              className="iso-glass"
              points={onLeft(b + d, a + offset, z, 9, 13)}
            />
          ))}
          {[41, 28, 15].map((offset) => (
            <polygon
              key={offset}
              className="iso-glass"
              points={onRight(a + w, b + offset, z, 9, 13)}
            />
          ))}
        </g>
      ))}
    </>
  );
}

/** A free plot waits for its first stone. */
function Sign() {
  const [x, y] = spot([4, 4, 0]);
  return (
    <g transform={`translate(${x} ${y})`}>
      <path className="iso-wood" d="M-3-30h6V0h-6z" />
      <path className="iso-door" d="M-24-56h48v28h-48z" />
      <path className="iso-line" d="M-11-36v-7l11-8 11 8v7z" />
    </g>
  );
}

/** Planted at the right corner, or where a beach meets the sea. */
function Flag({ beach }: { beach: boolean }) {
  const [x, y] = spot(beach ? [50, 2, 0] : [44, -46, 0]);
  return (
    <g transform={`translate(${x} ${y})`}>
      <path className="iso-line" d="M0 0v-46" />
      <path className="iso-roof" d="M0-46c10-5 16 5 28 0v18c-12 5-18-5-28 0z" />
    </g>
  );
}

function Beach({ color }: { color: string }) {
  const [x, y] = spot([6, 26, 0]);
  return (
    <>
      <path
        className="iso-sea"
        d={`M${spot([-55, -55, 0])}L${spot([55, -55, 0])}L${spot([55, -8, 0])}Q${spot([20, -26, 0])} ${spot([4, -12, 0])}T${spot([-55, -8, 0])}z`}
      />
      <path
        className="iso-path"
        d={`M${spot([44, -34, 0])}q-12-6-20-2t-18-2M${spot([10, -42, 0])}q-10-5-17-1t-15-2`}
      />
      <Palm a={-46} b={-20} size={1.2} />
      <BoardBuilding of="hut" color={color} x={x} y={y} scale={190}>
        <polygon
          className="iso-roof"
          points={points([0, 14, 0], [32, 14, 0], [32, 33, 0], [0, 33, 0])}
        />
        <polygon
          className="iso-white"
          points={points([11, 14, 0], [21, 14, 0], [21, 33, 0], [11, 33, 0])}
        />
      </BoardBuilding>
    </>
  );
}

/** Where one, two and three houses stand on the lot, and how large. */
const HOUSES = [
  [{ x: 120, y: 140, scale: 1 }],
  [
    { x: 87, y: 130, scale: 0.76 },
    { x: 150, y: 148, scale: 0.76 },
  ],
  [
    { x: 134, y: 106, scale: 0.64 },
    { x: 78, y: 134, scale: 0.64 },
    { x: 142, y: 158, scale: 0.64 },
  ],
] as const;

/**
 * A lot of the board as a toy to hold: its ground, its buildings, its flag. The
 * buildings are the board's own models; the drawings only stand in for them.
 */
export default function CityIllustration({
  level,
  color,
  city = null,
  accent = "#5fb56c",
  resort = false,
  flag = false,
}: {
  level: BuildLevel;
  /** The owner's colour, on roofs and flag. */
  color: string;
  /** The city whose own Hotel to show, from `hotelCity`; null for the grand one. */
  city?: HotelCity | null;
  /** The country's colour, around the ground. */
  accent?: string;
  resort?: boolean;
  /** An owned or chosen lot flies a flag in the player's color. */
  flag?: boolean;
}) {
  return (
    <svg
      className="city-art"
      viewBox="6 26 228 192"
      style={{ "--roof": color, "--accent": accent } as CSSProperties}
      aria-hidden="true"
      focusable="false"
    >
      <Lot ground={resort ? "sand" : "grass"}>
        {resort ? (
          <Beach color={color} />
        ) : level === 0 ? (
          <>
            <Tree a={-42} b={-30} size={1.15} />
            <polygon
              className="iso-plot"
              points={points(
                [-26, -26, 0],
                [30, -26, 0],
                [30, 30, 0],
                [-26, 30, 0],
              )}
            />
            <Sign />
          </>
        ) : level <= 3 ? (
          <>
            {level < 3 && <Tree a={-44} b={-40} />}
            {/* Every house is one picture, drawn once and made smaller here. */}
            {HOUSES[level - 1].map(({ x, y, scale }) => (
              <g key={x} transform={`translate(${x} ${y}) scale(${scale})`}>
                <BoardBuilding of="house" color={color} x={0} y={2} scale={193}>
                  <g transform="translate(-120 -140)">
                    <House a={-22} b={-22} size={1.4} />
                  </g>
                </BoardBuilding>
              </g>
            ))}
          </>
        ) : (
          <>
            <Tree a={-46} b={24} size={0.9} />
            <BoardBuilding
              of={level === 5 ? "landmark" : (city ?? "hotel")}
              color={color}
              x={120}
              y={142}
              scale={138}
            >
              <Tower />
            </BoardBuilding>
          </>
        )}
        {flag && <Flag beach={resort} />}
      </Lot>
    </svg>
  );
}
