import { lazy, Suspense, useId } from "react";
import type { Seat } from "../../shared/engine/index.js";
import { useLocale } from "../i18n.js";
import type { RoomDebugState } from "../net/room-debug.js";
import type { PingState } from "../net/use-cloudflare-ping.js";
import { fullMoney } from "./board-display.js";
import RoomDebug, { translatedRegion } from "./RoomDebug.js";
import "./DebugSettings.css";

/** Not worth its weight on the first page; without it, the rest is still there. */
const SoundDebug = lazy(() =>
  import("./SoundDebug.js").catch(() => ({ default: () => <></> })),
);

export type DebugSettingsProps = {
  hasGame: boolean;
  connection: string;
  ping: PingState;
  roomDebug: RoomDebugState | null;
  ownSeat: Seat | null;
  bank: { received: number; paidOut: number; balance: number } | null;
};

/** Connection, room, sound and bank diagnostics. Mount it only while it is on screen. */
export default function DebugSettings({
  hasGame,
  connection,
  ping,
  roomDebug,
  ownSeat,
  bank,
}: DebugSettingsProps) {
  const { locale, t } = useLocale();
  const id = useId();
  const sample = ping.status === "success" ? ping.value : null;
  const unavailable = t("Indisponible", "Unavailable");
  const entryPoint =
    sample?.runtime === "local"
      ? t("Local", "Local")
      : sample?.colo
        ? [sample.colo, sample.location].filter(Boolean).join(" · ")
        : unavailable;
  const regionLabel = translatedRegion(sample?.region ?? null, t);
  const connectionLabel =
    connection === "online"
      ? t("Connectée", "Connected")
      : connection === "offline"
        ? t("Hors ligne", "Offline")
        : connection === "connecting"
          ? t("Connexion en cours…", "Connecting…")
          : t("Reconnexion en cours…", "Reconnecting…");

  return (
    <div className="pause-debug" data-runtime={sample?.runtime ?? "unknown"}>
      <div className="pause-debug-grid" data-room={Boolean(roomDebug)}>
        {roomDebug && <RoomDebug value={roomDebug} ownSeat={ownSeat} />}
        <section
          className="pause-debug-edge"
          aria-labelledby={`${id}-http-title`}
        >
          <h3 id={`${id}-http-title`}>
            {t("Connexion HTTP", "HTTP connection")}
          </h3>
          <dl>
            <div>
              <dt>{t("Ping Cloudflare", "Cloudflare ping")}</dt>
              <dd role="status">
                {ping.status === "success"
                  ? `${ping.value.latencyMs} ms`
                  : ping.status === "loading"
                    ? t("Mesure en cours…", "Measuring…")
                    : unavailable}
              </dd>
            </div>
            <div>
              <dt>
                {t("Point d’entrée Cloudflare", "Cloudflare entry point")}
              </dt>
              <dd>{entryPoint}</dd>
            </div>
            <div>
              <dt>{t("Région", "Region")}</dt>
              <dd>{regionLabel}</dd>
            </div>
            <div>
              <dt>{t("Service de jeu", "Game service")}</dt>
              <dd>polytour</dd>
            </div>
            <div>
              <dt>{t("Hôte", "Host")}</dt>
              <dd>{sample?.hostname ?? unavailable}</dd>
            </div>
            {hasGame && (
              <div>
                <dt>{t("Connexion de la partie", "Game connection")}</dt>
                <dd>{connectionLabel}</dd>
              </div>
            )}
          </dl>
          <p className="pause-debug-note">
            {ping.status === "success" ? (
              <>
                {t("Dernière mesure : ", "Last measured: ")}
                <time dateTime={new Date(ping.value.checkedAt).toISOString()}>
                  {new Date(ping.value.checkedAt).toLocaleTimeString(
                    locale === "fr" ? "fr-CH" : "en-GB",
                  )}
                </time>
                {t(" · Toutes les 5 s.", " · Every 5 s.")}
              </>
            ) : ping.status === "error" ? (
              t(
                "Mesure impossible. Nouvelle tentative dès que la connexion le permet.",
                "Could not measure. Retrying when the connection allows.",
              )
            ) : (
              t("Actualisation toutes les 5 s.", "Updated every 5 s.")
            )}
          </p>
          <p className="pause-debug-note">
            {t(
              "Ping HTTP vers Cloudflare, distinct de la latence de la partie.",
              "HTTP ping to Cloudflare, separate from the game’s latency.",
            )}
          </p>
        </section>
        <Suspense>
          <SoundDebug />
        </Suspense>
        {bank && (
          <section
            className="pause-debug-bank"
            aria-labelledby={`${id}-bank-title`}
          >
            <h3 id={`${id}-bank-title`}>{t("Banque", "Bank")}</h3>
            <dl>
              <div>
                <dt>{t("Versé aux joueurs", "Paid to players")}</dt>
                <dd>{fullMoney(bank.paidOut)}</dd>
              </div>
              <div>
                <dt>{t("Reçu des joueurs", "Received from players")}</dt>
                <dd>{fullMoney(bank.received)}</dd>
              </div>
              <div>
                <dt>{t("Solde du compte", "Account balance")}</dt>
                <dd data-negative={bank.balance < 0}>
                  {bank.balance > 0 ? "+" : ""}
                  {fullMoney(bank.balance)}
                </dd>
              </div>
            </dl>
            <p className="pause-debug-note">
              {t(
                "Le compte de la banque démarre à 0. Salaires et primes le font baisser ; taxes et amendes le font monter. Les achats, constructions et ventes de propriétés n’y passent pas.",
                "The bank account starts at 0. Salaries and bonuses lower it; taxes and fines raise it. Property purchases, building and sales don’t go through it.",
              )}
            </p>
          </section>
        )}
      </div>
    </div>
  );
}
