import { Component, createRef, type ReactNode } from "react";
import { boardSpan } from "./sheet-dock.js";

type Place = "home" | "lobby";
type Props = { place: Place; still: boolean; children: ReactNode };

/** Where the board stands in its frame: always in the middle, as wide as fits. */
function boardIn({ left, top, width, height }: DOMRect) {
  return {
    x: left + width / 2,
    y: top + height / 2,
    span: boardSpan(
      { width, height, ui: 1 },
      { top: 0, right: 0, bottom: 0, left: 0 },
    ),
  };
}

/**
 * The one board of the home page and the lobby. It stays mounted from one to
 * the other and slides to its new place while the panel opens, so the first
 * step into a room never loses sight of it.
 */
export default class ShellBoard extends Component<Props> {
  private readonly stage = createRef<HTMLDivElement>();

  /** The place it leaves, read before the page changes under it. */
  getSnapshotBeforeUpdate(before: Props): DOMRect | null {
    return before.place === this.props.place
      ? null
      : (this.stage.current?.getBoundingClientRect() ?? null);
  }

  componentDidUpdate(_props: Props, _state: unknown, left: DOMRect | null) {
    const stage = this.stage.current;
    if (!left || !stage || this.props.still) return;
    const from = boardIn(left);
    const to = boardIn(stage.getBoundingClientRect());
    // A narrow window hides the board of the lobby.
    if (from.span <= 0 || to.span <= 0) return;
    stage.animate(
      [
        {
          transform: `translate(${from.x - to.x}px, ${from.y - to.y}px) scale(${from.span / to.span})`,
        },
        { transform: "none" },
      ],
      // The panel opens with the same --slow and --ease.
      { duration: 320, easing: "cubic-bezier(0.2, 0.75, 0.2, 1)" },
    );
  }

  render() {
    const { place, children } = this.props;
    return (
      <div className="shell-world water">
        <div
          ref={this.stage}
          className={
            place === "home" ? "welcome-board-preview" : "room-preview"
          }
        >
          {children}
        </div>
      </div>
    );
  }
}
