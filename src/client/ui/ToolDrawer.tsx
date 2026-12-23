import { type ReactNode, useEffect, useRef } from "react";
import { translate as t } from "../i18n.js";
import Icon from "./Icon.js";
import { useSheetMotion } from "./sheet-motion.js";
import type { GameTool } from "./ToolRail.js";

/** Journal, dice and room: one drawer beside the rail, whatever it holds. */
export default function ToolDrawer({
  tool,
  title,
  covered,
  onClose,
  children,
}: {
  tool: Exclude<GameTool, null>;
  title: string;
  /** A decision about a place takes the floor until it is answered. */
  covered: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const drawer = useRef<HTMLElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  useSheetMotion(drawer, "left");
  // biome-ignore lint/correctness/useExhaustiveDependencies: another tool in the same drawer takes the focus again.
  useEffect(() => {
    const frame = requestAnimationFrame(() =>
      close.current?.focus({ preventScroll: true }),
    );
    return () => cancelAnimationFrame(frame);
  }, [tool]);
  return (
    <section
      id="game-tool-panel"
      ref={drawer}
      className={`tool-drawer sheet surface tool-drawer--${tool}`}
      data-covered={covered}
      aria-labelledby="tool-title"
    >
      <div className="sheet-header">
        <h2 id="tool-title">{title}</h2>
        <button
          ref={close}
          type="button"
          className="icon-button"
          aria-label={t("Fermer les outils", "Close tools")}
          onClick={onClose}
        >
          <Icon name="close" size={20} />
        </button>
      </div>
      <div className="sheet-body">{children}</div>
    </section>
  );
}
