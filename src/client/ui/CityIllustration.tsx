import {
  Component,
  type ComponentType,
  type CSSProperties,
  lazy,
  type ReactNode,
  Suspense,
  useContext,
} from "react";
import { type BoardRule, getBoard } from "../../shared/board/index.js";
import type { BuildLevel } from "../../shared/board/types.js";
import type { LotImageProps } from "../scene/LotImage.js";
import { tileColor } from "./board-display.js";
import LightLot, { LightPictures } from "./LightLot.js";
import "./CityIllustration.css";

// Lazy: the picture is drawn from the 3D models, and three.js must stay out of
// the first page.
let loaded: ComponentType<LotImageProps> | null = null;
const load = async () => {
  const [file] = await Promise.all([
    import("../scene/LotImage.js"),
    import("../scene/buildings/files.js").then(({ loadBuildings }) =>
      loadBuildings(),
    ),
  ]);
  loaded = file.default;
  return file;
};
const LazyImage = lazy(load);

/** Fetches what draws the lots, so that the first card shows them at once. */
export const preloadBuildings: () => Promise<unknown> = load;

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

/** The empty block, in the country's colour, until its picture is there. */
function Block() {
  return (
    <>
      <path className="lot-side" d="M10 140 120 195v17L10 157z" />
      <path className="lot-side-shade" d="M230 140 120 195v17l110-55z" />
      <path className="lot-top" d="M120 85 230 140 120 195 10 140z" />
    </>
  );
}

/**
 * A lot of the board as a toy to hold: its printed ground, the buildings of the
 * 3D scene in the owner's colour, and on bare land the owner's flag. A plain
 * block takes its place while it loads, and for good when it cannot: a tab left
 * open across an update no longer finds the file.
 */
export default function CityIllustration({
  tile,
  boardRule = "country",
  level,
  color,
  free = false,
}: {
  tile: number;
  boardRule?: BoardRule;
  level: BuildLevel;
  /** The owner's colour, on roofs and flag. */
  color: string;
  /** Nobody owns it: the land carries a sign, a beach its parasol. */
  free?: boolean;
}) {
  const light = useContext(LightPictures);
  const LotImage = loaded ?? LazyImage;
  const block = <Block />;
  const beach = getBoard(boardRule)[tile].kind === "resort";
  return (
    <svg
      className="city-art"
      data-level={level}
      viewBox="6 26 228 192"
      style={{ "--accent": tileColor(tile, { boardRule }) } as CSSProperties}
      aria-hidden="true"
      focusable="false"
    >
      {light ? (
        <>
          {block}
          <LightLot beach={beach} level={level} color={color} free={free} />
        </>
      ) : (
        <PictureBoundary fallback={block}>
          <Suspense fallback={block}>
            <LotImage
              tile={tile}
              boardRule={boardRule}
              beach={beach}
              level={level}
              color={color}
              free={free}
            />
          </Suspense>
        </PictureBoundary>
      )}
    </svg>
  );
}
