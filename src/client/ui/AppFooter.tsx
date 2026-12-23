import { translate as t } from "../i18n.js";
import type { PingState } from "../net/use-cloudflare-ping.js";
import Changelog from "./Changelog.js";
import NetworkStatus from "./NetworkStatus.js";
import "./AppFooter.css";

export default function AppFooter({
  ping,
  onNetwork,
}: {
  /** Null hides the network reading: it is a debugging aid. */
  ping: PingState | null;
  onNetwork: () => void;
}) {
  return (
    <footer className="lobby-footer">
      <span className="lobby-credit">
        <span>{t("Un jeu Rusutsu Studios", "A Rusutsu Studios game")}</span>
        <span aria-hidden="true">-</span>
        <span>{t("Créé par Poli & GJJS", "Made by Poli & GJJS")}</span>
        {ping && (
          <>
            <span aria-hidden="true">-</span>
            <NetworkStatus
              className="lobby-network"
              ping={ping}
              onClick={onNetwork}
            />
          </>
        )}
      </span>
      <a
        href="https://github.com/Rusutsu-Studios/Polytour/"
        target="_blank"
        rel="noopener"
      >
        {t("Voir sur GitHub", "View on GitHub")}
      </a>
      <Changelog />
    </footer>
  );
}
