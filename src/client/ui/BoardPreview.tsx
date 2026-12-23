import type { ErrorInfo, ReactNode } from "react";
import { Component, lazy, Suspense } from "react";
import type { PawnId } from "../../shared/board/index.js";
import type { GameConfig, Seat } from "../../shared/engine/index.js";
import { translate as t } from "../i18n.js";
import { useSettings } from "../settings/store.js";
import BoardFallback from "./BoardFallback.js";
import SpaceArt from "./SpaceArt.js";

export const BoardScene = lazy(() => import("../scene/BoardScene.js"));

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

/** The empty board of the home page and the lobby. */
export default function BoardPreview({
  config,
  pawns,
  viewResetKey,
  onSelect,
  onAvailable,
}: {
  config: GameConfig;
  /** The figurines standing on Start: everyone at the lobby's table. */
  pawns?: Readonly<Partial<Record<Seat, PawnId>>>;
  viewResetKey: number;
  onSelect: (tile: number) => void;
  onAvailable: (available: boolean) => void;
}) {
  const { boardViewLocked, graphics, boardCenter } = useSettings();
  return (
    <SceneBoundary
      onError={() => onAvailable(false)}
      fallback={
        <BoardFallback state={null} config={config} onSelect={onSelect} />
      }
    >
      <Suspense fallback={<SceneLoading />}>
        <BoardScene
          state={null}
          config={config}
          pawns={pawns}
          selected={null}
          onSelect={onSelect}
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
