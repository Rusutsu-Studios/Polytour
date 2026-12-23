import type { ComponentProps } from "react";
import { translate as t } from "../i18n.js";
import ActionButton from "./ActionButton.js";
import Icon, { type IconName } from "./Icon.js";
import SoundToggle from "./SoundToggle.js";
import "./ToolRail.css";

export type GameTool = "journal" | "proof" | "room" | null;

/** One tool: its name is the tooltip, on the side the board leaves free. */
function RailButton({
  icon,
  label,
  hint = "",
  className = "",
  children,
  ...props
}: ComponentProps<typeof ActionButton> & {
  icon: IconName;
  label: string;
  hint?: string;
}) {
  return (
    <ActionButton
      type="button"
      className={`game-tool-button ${className}`}
      aria-label={label}
      data-help-title={label}
      data-help-message={hint}
      data-help-pin="false"
      {...props}
    >
      <Icon name={icon} size={20} />
      {children}
    </ActionButton>
  );
}

/** The slim bar at the left edge: the view, what to read, then the session. */
export default function ToolRail({
  open,
  zoomAvailable,
  verifiable,
  verified,
  askingToJoin,
  menuOpen,
  onViewReset,
  onTool,
  onRules,
  onHelp,
  onMenu,
}: {
  open: GameTool;
  zoomAvailable: boolean;
  /** Older rooms still roll with drand and offer their proof. */
  verifiable: boolean;
  verified: boolean;
  askingToJoin: number;
  menuOpen: boolean;
  onViewReset: () => void;
  onTool: (tool: Exclude<GameTool, null>, trigger: HTMLButtonElement) => void;
  onRules: (trigger: HTMLButtonElement) => void;
  onHelp: () => void;
  onMenu: () => void;
}) {
  const invite = t("Inviter des joueurs", "Invite players");
  return (
    <nav
      className="game-tools"
      data-help-side="right"
      aria-label={t("Outils de la partie", "Game tools")}
    >
      <div>
        <RailButton
          icon="target"
          label={t("Recentrer le plateau", "Reset board view")}
          hint={t(
            "Revenir à la vue par défaut.",
            "Return to the default view.",
          )}
          disabled={!zoomAvailable}
          disabledReason={t(
            "Le recentrage est disponible sur le plateau 3D.",
            "Reset view is available on the 3D board.",
          )}
          onClick={onViewReset}
        />
        <SoundToggle compact />
      </div>
      <div>
        <RailButton
          icon="journal"
          label={t("Carnet de voyage", "Game log")}
          aria-expanded={open === "journal"}
          aria-controls="game-tool-panel"
          onClick={(event) => onTool("journal", event.currentTarget)}
        />
        <RailButton
          icon={verifiable ? "shield" : "dice"}
          className={verified ? "proof-verified" : ""}
          label={
            verifiable
              ? t("Dés et preuve", "Dice and proof")
              : t("À propos des dés", "About the dice")
          }
          aria-expanded={open === "proof"}
          onClick={(event) => onTool("proof", event.currentTarget)}
        />
        <RailButton
          icon="sliders"
          label={t("Règles de la partie", "Game rules")}
          aria-haspopup="dialog"
          onClick={(event) => onRules(event.currentTarget)}
        />
        <RailButton
          icon="book"
          label={t("Comment jouer", "How to play")}
          onClick={onHelp}
        />
      </div>
      <div>
        <RailButton
          icon="people"
          label={invite}
          aria-label={
            askingToJoin
              ? t(
                  `Inviter des joueurs · ${askingToJoin} demande${askingToJoin > 1 ? "s" : ""} d’entrée`,
                  `Invite players · ${askingToJoin} asking to join`,
                )
              : invite
          }
          aria-expanded={open === "room"}
          onClick={(event) => onTool("room", event.currentTarget)}
        >
          {askingToJoin > 0 && (
            <span className="badge tool-badge" aria-hidden="true">
              {askingToJoin}
            </span>
          )}
        </RailButton>
        <RailButton
          icon="pause"
          label={t("Menu pause", "Pause menu")}
          aria-haspopup="dialog"
          aria-expanded={menuOpen}
          onClick={onMenu}
        />
      </div>
    </nav>
  );
}
