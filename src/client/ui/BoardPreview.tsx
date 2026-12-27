import type { ErrorInfo, ReactNode } from "react";
import { Component, lazy, Suspense } from "react";
import { type PawnId, SEATS } from "../../shared/board/index.js";
import type { GameConfig, Seat } from "../../shared/engine/index.js";
import { translate as t } from "../i18n.js";
import { useSettings } from "../settings/store.js";
import BoardFallback from "./BoardFallback.js";
import SpaceArt from "./SpaceArt.js";

/** The board, with every piece and building it may have to stand on it. */
export const BoardScene = lazy(async () => {
  const [scene] = await Promise.all([
    import("../scene/BoardScene.js"),
    import("../scene/pawns/files.js").then(({ loadPawns }) => loadPawns()),
    import("../scene/buildings/files.js").then(({ loadBuildings }) =>
      loadBuildings(),
    ),
  ]);
  return scene;
});

export class SceneBoundary extends Component<
  { children: ReactNode; fallback: ReactNode; onError?: () => void },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(_error: Error, _info: ErrorInfo) {
    /* Keep the accessible board available without WebGL. */
    this.props.onError?.();
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export function SceneLoading() {
  return (
    <div className="scene-loading">
      <SpaceArt kind="roll" />
      {t("Votre plateau prend place…", "Loading board…")}
    </div>
  );
}

/** The match could not be fetched: the page has to be opened again. */
export function SceneLost() {
  return (
    <div className="scene-loading scene-lost" role="alert">
      <SpaceArt kind="roll" />
      <p>{t("Le plateau n’a pas pu se charger.", "The board did not load.")}</p>
      <button
        type="button"
        className="button primary"
        onClick={() => window.location.reload()}
      >
        {t("Recharger la page", "Reload the page")}
      </button>
    </div>
  );
}

/** No space has a card to open before the match. */
function ignoreSpace() {}

/** The empty board of the home page and the lobby. */
export default function BoardPreview({
  config,
  pawns,
  viewResetKey,
  onAvailable,
}: {
  config: GameConfig;
  /** The pieces standing on Start: everyone at the lobby's table. */
  pawns?: Readonly<Partial<Record<Seat, PawnId>>>;
  viewResetKey: number;
  onAvailable: (available: boolean) => void;
}) {
  const { boardViewLocked, graphics, boardCenter } = useSettings();
  const flat = (
    <BoardFallback
      state={null}
      waiting={SEATS.filter((seat) => pawns?.[seat])}
      config={config}
      onSelect={ignoreSpace}
    />
  );
  if (graphics === "toaster") return flat;
  return (
    <SceneBoundary onError={() => onAvailable(false)} fallback={flat}>
      <Suspense fallback={<SceneLoading />}>
        <BoardScene
          state={null}
          config={config}
          pawns={pawns}
          selected={null}
          onSelect={ignoreSpace}
          preview
          viewResetKey={viewResetKey}
          viewLocked={boardViewLocked}
          onWebGlAvailableChange={onAvailable}
          graphics={graphics}
          center={boardCenter}
        />
      </Suspense>
    </SceneBoundary>
  );
}
