import type { ErrorInfo, ReactNode } from "react";
import { Component, lazy, Suspense } from "react";
import type { GameConfig } from "../../shared/engine/index.js";
import { translate as t } from "../i18n.js";
import { useSettings } from "../settings/store.js";
import BoardFallback from "./BoardFallback.js";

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
      <span className="spinner" />
      {t("Chargement du plateau…", "Loading board…")}
    </div>
  );
}

/** The board as it will be played, live behind the home and lobby panels. */
export default function BoardPreview({
  config,
  onSelect,
  viewResetKey,
  onAvailableChange,
}: {
  config: GameConfig;
  onSelect: (tile: number) => void;
  viewResetKey: number;
  onAvailableChange: (available: boolean) => void;
}) {
  const { boardZoom, boardViewLocked, graphics } = useSettings();
  return (
    <SceneBoundary
      onError={() => onAvailableChange(false)}
      fallback={
        <BoardFallback state={null} config={config} onSelect={onSelect} />
      }
    >
      <Suspense fallback={<SceneLoading />}>
        <BoardScene
          state={null}
          config={config}
          selected={null}
          onSelect={onSelect}
          preview
          zoom={boardZoom}
          viewResetKey={viewResetKey}
          viewLocked={boardViewLocked}
          onWebGlAvailableChange={onAvailableChange}
          graphics={graphics}
        />
      </Suspense>
    </SceneBoundary>
  );
}
