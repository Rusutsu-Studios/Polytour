import { useEffect, useState } from "react";
import { useLocale } from "../i18n.js";
import { updateSettings, useSettings } from "../settings/store.js";
import ActionButton from "./ActionButton.js";
import BoardCenterPicker from "./BoardCenterPicker.js";
import { PLAYER_COLORS } from "./board-display.js";
import CityIllustration from "./CityIllustration.js";
import Icon from "./Icon.js";
import PlayerCrew from "./PlayerCrew.js";
import SegmentedSetting from "./SegmentedSetting.js";

const GRAPHICS_ROOF = PLAYER_COLORS[0];

/** The machine it is named after, painted like the figurines. */
const POTATO = (
  <svg viewBox="0 0 120 88" aria-hidden="true" focusable="false">
    <defs>
      <radialGradient id="potato-skin" cx="36%" cy="26%" r="82%">
        <stop offset="0" stopColor="#f3c988" />
        <stop offset="0.5" stopColor="#dd9f58" />
        <stop offset="1" stopColor="#a9652c" />
      </radialGradient>
    </defs>
    <ellipse cx="60" cy="80" rx="34" ry="5" fill="#2a1a5e" opacity="0.18" />
    <path
      fill="url(#potato-skin)"
      d="M21 46C17 23 36 6 61 6c27 0 43 15 39 40-3 21-18 33-41 33-24 0-36-13-38-33z"
    />
    <path
      fill="#8a4d1f"
      opacity="0.55"
      d="M31 55a3 2 0 1 0 6 0 3 2 0 1 0-6 0M84 27a3.4 2.2 0 1 0 6.8 0 3.4 2.2 0 1 0-6.8 0M80 64a2.6 1.7 0 1 0 5.2 0 2.6 1.7 0 1 0-5.2 0"
    />
    <path
      fill="#ffffff"
      opacity="0.4"
      d="M34 30c4-9 12-14 22-15-9 4-15 9-19 17-2 3-5 1-3-2z"
    />
    <path
      fill="#4a2413"
      d="M46 42a4.2 5.6 0 1 0 8.4 0 4.2 5.6 0 1 0-8.4 0M68 42a4.2 5.6 0 1 0 8.4 0 4.2 5.6 0 1 0-8.4 0M52 54.5c2.6 3 5.6 4.5 9.2 4.5s6.6-1.5 9.2-4.5c1.2-1.4 3.2.2 2.2 1.8-2.8 4.2-6.6 6.2-11.4 6.2s-8.6-2-11.4-6.2c-1-1.6 1-3.2 2.2-1.8z"
    />
    <path
      fill="#ffffff"
      d="M50.2 39.5a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0M72.2 39.5a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0"
    />
  </svg>
);

/** The one below it: this machine only draws a board from above. */
const TOASTER = (
  <svg viewBox="0 0 120 88" aria-hidden="true" focusable="false">
    <ellipse cx="60" cy="80" rx="42" ry="5" fill="#2a1a5e" opacity="0.18" />
    <path fill="#c98645" d="M38 36V15c-5-3-3-10 4-10h36c7 0 9 7 4 10v21z" />
    <path fill="#f6d9a0" d="M42 36V14c-3-2-2-5 2-5h32c4 0 5 3 2 5v22z" />
    <path
      fill="#8fa3b8"
      d="M20 44c0-9 5-14 14-14h52c9 0 14 5 14 14v24c0 6-3 9-9 9H29c-6 0-9-3-9-9z"
    />
    <path
      fill="#c6d3df"
      d="M20 44c0-9 5-14 14-14h52c9 0 14 5 14 14v13c0 5-3 8-9 8H29c-6 0-9-3-9-8z"
    />
    <path fill="#54637a" d="M34 33h52c3 0 3 5 0 5H34c-3 0-3-5 0-5z" />
    <path
      fill="#ffffff"
      opacity="0.7"
      d="M27 46c0-3 2-5 5-5h5c-5 2-7 5-7 10-1 2-3 1-3-1z"
    />
    <path fill="#e8352e" d="M99 42h9c3 0 3 7 0 7h-9z" />
    <path
      fill="#2a1a5e"
      d="M45 50a3.6 4.8 0 1 0 7.2 0 3.6 4.8 0 1 0-7.2 0M67 50a3.6 4.8 0 1 0 7.2 0 3.6 4.8 0 1 0-7.2 0M53 58c2 2.300 4 3.400 6.700 3.400s4.700-1.100 6.700-3.400c1-1 2.600.1 1.800 1.500-2.200 3.300-5 4.800-8.500 4.800s-6.300-1.500-8.500-4.800c-.8-1.400.8-2.500 1.800-1.500z"
    />
  </svg>
);

export type VideoSettingsProps = {
  /** False while the flat fallback board is on screen. */
  zoomAvailable: boolean;
};

const BROWSER_FULLSCREEN = "(display-mode: fullscreen)";

/**
 * Whether the browser itself fills the screen, as F11 makes it. A page can
 * neither end that nor add anything to it. A Mac window in full screen may keep
 * its toolbar: the page then lacks the shape of the screen, and can still grow.
 */
function filledByBrowser(): boolean {
  return (
    !document.fullscreenElement &&
    window.matchMedia(BROWSER_FULLSCREEN).matches &&
    // The zoom of the browser changes the size of the page, never its shape.
    (innerHeight / innerWidth) * screen.width >= screen.height - 4
  );
}

export function useFullscreen() {
  const { t } = useLocale();
  const [active, setActive] = useState(Boolean(document.fullscreenElement));
  const [byBrowser, setByBrowser] = useState(filledByBrowser);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const changed = () => {
      setActive(Boolean(document.fullscreenElement));
      setByBrowser(filledByBrowser());
    };
    const mode = window.matchMedia(BROWSER_FULLSCREEN);
    document.addEventListener("fullscreenchange", changed);
    mode.addEventListener("change", changed);
    window.addEventListener("resize", changed);
    return () => {
      document.removeEventListener("fullscreenchange", changed);
      mode.removeEventListener("change", changed);
      window.removeEventListener("resize", changed);
    };
  }, []);
  async function toggle() {
    setFailed(false);
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      setFailed(true);
    }
  }
  const supported = document.fullscreenEnabled;
  return {
    active: active || byBrowser,
    failed,
    supported,
    /** Why the button can do nothing now, if so. */
    blocked: !supported
      ? t(
          "Le plein écran est indisponible dans ce navigateur.",
          "Fullscreen is unavailable in this browser.",
        )
      : byBrowser
        ? t(
            "Ce plein écran vient du navigateur. Appuyez sur F11 pour en sortir (Ctrl + Cmd + F sur Mac).",
            "This fullscreen comes from the browser. Press F11 to leave it (Ctrl + Cmd + F on a Mac).",
          )
        : undefined,
    toggle,
  };
}

/** How the game looks on this screen. */
export default function VideoSettings({ zoomAvailable }: VideoSettingsProps) {
  const { t } = useLocale();
  const { graphics } = useSettings();
  const fullscreen = useFullscreen();
  return (
    <>
      <SegmentedSetting
        className="graphics-quality"
        icon="graphics"
        label={t("Graphismes", "Graphics")}
        options={[
          {
            value: "toaster",
            label: t("Grille-pain", "Toaster"),
            art: TOASTER,
          },
          { value: "potato", label: "Potato PC", art: POTATO },
          {
            value: "low",
            label: t("Faible", "Low"),
            art: <CityIllustration tile={3} level={1} color={GRAPHICS_ROOF} />,
          },
          {
            value: "high",
            label: t("Élevé", "High"),
            art: <CityIllustration tile={3} level={3} color={GRAPHICS_ROOF} />,
          },
        ]}
        value={graphics}
        onChange={(value) => updateSettings({ graphics: value })}
      />
      {/* The flat board has no middle to dress. */}
      {zoomAvailable && <BoardCenterPicker setting />}
      <div className="settings-actions">
        <ActionButton
          type="button"
          className="button secondary pause-action"
          aria-pressed={fullscreen.active}
          disabled={Boolean(fullscreen.blocked)}
          disabledReason={fullscreen.blocked}
          onClick={() => void fullscreen.toggle()}
        >
          <Icon name="fullscreen" size={18} />
          {fullscreen.active
            ? t("Quitter le plein écran", "Exit fullscreen")
            : t("Plein écran", "Fullscreen")}
        </ActionButton>
      </div>
      {fullscreen.failed && (
        <p className="pause-error" role="status">
          {t(
            "Le navigateur n’a pas pu changer le mode plein écran. Réessayez.",
            "The browser could not change fullscreen mode. Try again.",
          )}
        </p>
      )}
      {/* They stand still on Potato PC. */}
      <div className="settings-floor">
        <PlayerCrew />
      </div>
    </>
  );
}
