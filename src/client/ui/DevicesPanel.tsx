import {
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import type { Seat } from "../../shared/engine/index.js";
import { MAX_LINKED_DEVICES } from "../../shared/protocol/index.js";
import { type Display, isPhone, linkUrl } from "../display.js";
import { en, useLocale } from "../i18n.js";
import type { useRoom } from "../net/room.js";
import ActionButton from "./ActionButton.js";
import HoldToShow from "./HoldToShow.js";
import Icon, { type IconName } from "./Icon.js";
import PlayerAvatar from "./PlayerAvatar.js";
import QrCode from "./QrCode.js";
import RoomCode from "./RoomCode.js";
import { deviceSeats } from "./RoomPeople.js";
import { useSeatLink } from "./seat-link.js";
import "./DevicesPanel.css";

type Props = {
  room: ReturnType<typeof useRoom>;
  code: string;
  streamer: boolean;
  display: Display;
  onDisplay: (display: Display) => void;
};

/**
 * The one way to the TV mode, from every page of a room: what this screen shows,
 * and how to add a phone or a television.
 */
export default function DevicesButton({
  tool = false,
  className = tool ? "game-tool-button" : "button secondary",
  children,
  ...props
}: Props & {
  className?: string;
  /** The icon alone, in the bar over a match. */
  tool?: boolean;
  /** Instead of the usual words, where the button has a place of its own. */
  children?: ReactNode;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={`${className} devices-button`}
        data-tool={tool ? "tv" : undefined}
        aria-label={t("Mode TV", "TV mode")}
        title={t("Mode TV", "TV mode")}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {tool ? (
          <Icon name="tv" size={24} />
        ) : (
          (children ?? (
            <>
              <Icon name="tv" size={22} />
              <span>{t("Mode TV", "TV mode")}</span>
            </>
          ))
        )}
      </button>
      {open && <DevicesPanel {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

function DevicesPanel({
  room,
  code,
  streamer,
  display,
  onDisplay,
  onClose,
}: Props & { onClose: () => void }) {
  const { t } = useLocale();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const phone = isPhone();
  const own = room.you?.seat ?? null;
  useLayoutEffect(() => {
    const element = dialog.current;
    const before = document.activeElement;
    element?.showModal();
    element?.querySelector<HTMLElement>("h2")?.focus();
    return () => {
      element?.close();
      if (before instanceof HTMLElement && before.isConnected) before.focus();
    };
  }, []);
  return createPortal(
    <dialog
      ref={dialog}
      className="devices-panel"
      data-phone={phone}
      aria-labelledby={`${id}-title`}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
      // A click on the backdrop reaches the dialog element itself.
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") event.stopPropagation();
      }}
    >
      <div className="toy-plate devices-head">
        <h2 id={`${id}-title`} tabIndex={-1}>
          {t("Mode TV", "TV mode")}
        </h2>
        <button
          type="button"
          className="icon-button"
          aria-label={t("Fermer", "Close")}
          onClick={onClose}
        >
          <Icon name="close" size={22} />
        </button>
      </div>
      <div className="devices-body">
        {room.error && (
          <p className="devices-error" role="alert">
            {room.error}
          </p>
        )}
        <ThisScreen
          display={display}
          onDisplay={(next) => {
            onDisplay(next);
            onClose();
          }}
        />
        {own !== null && (
          <PhoneSection
            room={room}
            code={code}
            own={own}
            phone={phone}
            streamer={streamer}
          />
        )}
        <TvSection room={room} code={code} own={own} streamer={streamer} />
      </div>
    </dialog>,
    document.body,
  );
}

/** What this very screen shows. A phone is too small to be the television. */
function ThisScreen({
  display,
  onDisplay,
}: {
  display: Display;
  onDisplay: (display: Display) => void;
}) {
  const { t } = useLocale();
  const id = useId();
  const choices: readonly {
    value: Display;
    icon: IconName;
    name: string;
    note: string;
  }[] = [
    {
      value: "board",
      icon: "board",
      name: t("Plateau", "Board"),
      note: t("Toute la partie ici.", "The whole game here."),
    },
    {
      value: "controller",
      icon: "gamepad",
      name: t("Manette", "Controller"),
      note: t("Vos choix, devant une télé.", "Your choices, facing a TV."),
    },
    {
      value: "tv",
      icon: "tv",
      name: t("Télé", "TV"),
      note: t("Le plateau pour tout le monde.", "The board for everyone."),
    },
  ];
  return (
    <section className="devices-section" data-section="screen">
      <h3 id={`${id}-title`}>{t("Cet écran", "This screen")}</h3>
      <fieldset className="screen-choices" aria-labelledby={`${id}-title`}>
        {choices
          .filter(({ value }) => value !== "tv" || !isPhone())
          .map(({ value, icon, name, note }) => (
            <button
              key={value}
              type="button"
              className="screen-choice"
              aria-pressed={display === value}
              onClick={() => onDisplay(value)}
            >
              <Icon name={icon} size={38} />
              <span>
                <strong>{name}</strong>
                <small>{note}</small>
              </span>
            </button>
          ))}
      </fieldset>
    </section>
  );
}

function PhoneSection({
  room,
  code,
  own,
  phone,
  streamer,
}: {
  room: Props["room"];
  code: string;
  own: Seat;
  phone: boolean;
  streamer: boolean;
}) {
  const { t } = useLocale();
  const mine = deviceSeats(room.lobby, own);
  const [chosen, setChosen] = useState<Seat | null>(null);
  // On a phone, the one who still needs a device is the friend beside it.
  const first = phone ? (mine[1] ?? own) : own;
  const seat = chosen !== null && mine.includes(chosen) ? chosen : first;
  // On a phone, the code is for a friend: this screen has other things to show.
  const [shown, setShown] = useState(!phone);
  const [held, setHeld] = useState(false);
  const [copied, setCopied] = useState(false);
  const entry = (each: Seat) =>
    room.lobby?.seats.find((candidate) => candidate.seat === each);
  const name = entry(seat)?.name ?? "";
  const devices = entry(own)?.devices ?? 1;
  const full = seat === own && devices > MAX_LINKED_DEVICES;
  const { phase, retry, used } = useSeatLink(room, seat, shown && !full);

  // The code worked: one more device for this player, or a friend who left
  // this screen for a phone of their own.
  const [linked, setLinked] = useState<string | null>(null);
  const before = useRef({ devices, mine });
  const usedRef = useRef(used);
  usedRef.current = used;
  useEffect(() => {
    const last = before.current;
    before.current = { devices, mine };
    const gone = last.mine.find((each) => !mine.includes(each));
    const friend = room.lobby?.seats.find(
      (candidate) =>
        candidate.seat === gone &&
        candidate.control === "human" &&
        candidate.controller === null,
    );
    if (!friend && devices <= last.devices) return;
    usedRef.current();
    setLinked(friend?.name ?? "");
    setShown(false);
  }, [devices, mine, room.lobby]);

  const url =
    phase.status === "ready"
      ? linkUrl(window.location.origin, code, phase.link.key)
      : null;
  const copy = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };
  return (
    <section className="devices-section" data-section="phone">
      <h3>
        <Icon name="phone" size={26} />
        {t("Ajouter un téléphone", "Add a phone")}
      </h3>
      {mine.length > 1 && (
        <fieldset
          className="devices-who"
          aria-label={t("Pour qui ?", "For whom?")}
        >
          {mine.map((each) => (
            <button
              key={each}
              type="button"
              className="devices-player"
              aria-pressed={each === seat}
              onClick={() => {
                setChosen(each);
                setLinked(null);
              }}
            >
              <PlayerAvatar seat={each} />
              <span>{entry(each)?.name}</span>
            </button>
          ))}
        </fieldset>
      )}
      <p>
        {seat !== own
          ? t(
              `${name} quitte cet écran et joue avec son propre téléphone. Son argent et ses villes le suivent.`,
              en`${name} leaves this screen and plays on their own phone, with the same cash and cities.`,
            )
          : phone
            ? t(
                "Un autre téléphone ou une tablette joue aussi pour vous, à la même place.",
                "Another phone or tablet also plays for you, in the same seat.",
              )
            : t(
                "Le téléphone devient votre manette : vos choix, votre argent, vos villes. Le plateau reste ici.",
                "The phone becomes your controller: your choices, cash and cities. The board stays here.",
              )}
      </p>
      {linked !== null && (
        <p className="devices-done" role="status">
          <Icon name="check" size={24} />
          {linked
            ? t(
                `${linked} joue maintenant avec son téléphone.`,
                en`${linked} now plays on their phone.`,
              )
            : t("Votre appareil est connecté.", "Your device is connected.")}
        </p>
      )}
      {full ? (
        <p className="devices-note">
          {t(
            "Quatre appareils jouent déjà pour vous. Déconnectez-les pour en ajouter un autre.",
            "Four devices already play for you. Disconnect them to add another one.",
          )}
        </p>
      ) : !shown ? (
        <button
          type="button"
          className="button ink"
          onClick={() => {
            setLinked(null);
            setShown(true);
          }}
        >
          <Icon name="phone" size={22} />
          {linked !== null
            ? t("Relier un autre appareil", "Link another device")
            : t("Afficher le code QR", "Show the QR code")}
        </button>
      ) : (
        <div className="devices-link">
          <div className="devices-qr" data-status={phase.status}>
            {url && streamer && !held ? (
              <Icon name="camera" size={84} />
            ) : url ? (
              <QrCode
                value={url}
                label={
                  seat === own
                    ? t(
                        "Code QR pour relier votre téléphone",
                        "QR code to link your phone",
                      )
                    : t(
                        `Code QR pour le téléphone de ${name}`,
                        en`QR code for ${name}’s phone`,
                      )
                }
              />
            ) : phase.status === "failed" ? (
              <button
                type="button"
                className="button secondary"
                onClick={retry}
              >
                <Icon name="reset" size={22} />
                {t("Réessayer", "Try again")}
              </button>
            ) : (
              <span role="status">
                <span className="spinner" />
                {room.connection === "online"
                  ? t("Le code arrive…", "Getting the code…")
                  : t("Reconnexion…", "Reconnecting…")}
              </span>
            )}
          </div>
          <div className="devices-how">
            {streamer && <HoldToShow held={held} onHeld={setHeld} />}
            <ol>
              <li>
                {t(
                  "Ouvrez l’appareil photo du téléphone.",
                  "Open the camera on the phone.",
                )}
              </li>
              <li>
                {t(
                  "Visez ce code, puis touchez le lien.",
                  "Point it at this code, then tap the link.",
                )}
              </li>
            </ol>
            <ActionButton
              type="button"
              className="text-button"
              disabled={!url}
              onClick={() => void copy()}
            >
              <Icon name={copied ? "check" : "copy"} size={18} />
              {copied
                ? t("Lien copié", "Link copied")
                : t("Copier le lien", "Copy the link")}
            </ActionButton>
            {phase.status === "ready" && (
              <small className="devices-clock">
                {t(
                  `Ce code sert une fois. Le suivant arrive dans ${clock(phase.secondsLeft)}.`,
                  en`This code works once. The next one comes in ${clock(phase.secondsLeft)}.`,
                )}
              </small>
            )}
          </div>
        </div>
      )}
      {devices > 1 && (
        <div className="devices-linked">
          <p>
            <Icon name="check" size={20} />
            {t(
              `${devices} appareils jouent pour vous.`,
              en`${devices} devices play for you.`,
            )}
          </p>
          {/* From a linked phone, the first device always stays. */}
          {(!room.you?.linked || devices > 2) && (
            <ActionButton
              type="button"
              className="text-button"
              disabled={room.connection !== "online"}
              waiting={room.pending}
              onClick={room.unlinkDevices}
            >
              {room.you?.linked
                ? t(
                    "Déconnecter mes autres téléphones",
                    "Disconnect my other phones",
                  )
                : t("Déconnecter mes téléphones", "Disconnect my phones")}
            </ActionButton>
          )}
        </div>
      )}
    </section>
  );
}

/** 9:32 */
const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

function TvSection({
  room,
  code,
  own,
  streamer,
}: {
  room: Props["room"];
  code: string;
  own: Seat | null;
  streamer: boolean;
}) {
  const { t } = useLocale();
  const leader = own !== null && own === room.lobby?.hostSeat;
  const screens = room.lobby?.screens ?? [];
  return (
    <section className="devices-section" data-section="tv">
      <h3>
        <Icon name="tv" size={26} />
        {t("Ajouter une télé", "Add a TV")}
      </h3>
      <ol>
        <li>
          {t(
            "Ouvrez le navigateur de la télé à cette adresse :",
            "Open the TV’s web browser at this address:",
          )}
          <b className="devices-address">{window.location.host}/tv</b>
        </li>
        <li>
          {t("Tapez le code de la salle :", "Type the room code:")}
          <RoomCode code={code} streamer={streamer} />
        </li>
      </ol>
      {screens.length > 0 && (
        <ul
          className="devices-screens"
          aria-label={t("Télés de la salle", "TVs in this room")}
        >
          {screens.map((screen, index) => (
            <li key={screen.id}>
              <Icon name="tv" size={22} />
              <span>
                <strong>{t(`Télé ${index + 1}`, en`TV ${index + 1}`)}</strong>
                <small>
                  {screen.asks
                    ? t("Demande à entrer", "Asks to join")
                    : screen.online
                      ? t("Affiche la partie", "Showing the game")
                      : t("Éteinte ou déconnectée", "Off or disconnected")}
                </small>
              </span>
              {leader && screen.asks && (
                <ActionButton
                  type="button"
                  className="text-button"
                  aria-pressed="true"
                  aria-label={t(
                    `Accepter la télé ${index + 1}`,
                    en`Accept TV ${index + 1}`,
                  )}
                  disabled={room.connection !== "online"}
                  waiting={room.pending}
                  onClick={() => room.admit(screen.id)}
                >
                  {t("Accepter", "Accept")}
                </ActionButton>
              )}
              {leader && (
                <ActionButton
                  type="button"
                  className="text-button"
                  aria-label={
                    screen.asks
                      ? t(
                          `Refuser la télé ${index + 1}`,
                          en`Decline TV ${index + 1}`,
                        )
                      : t(
                          `Retirer la télé ${index + 1}`,
                          en`Remove TV ${index + 1}`,
                        )
                  }
                  disabled={room.connection !== "online"}
                  waiting={room.pending}
                  onClick={() => room.removeScreen(screen.id)}
                >
                  {screen.asks
                    ? t("Refuser", "Decline")
                    : t("Retirer", "Remove")}
                </ActionButton>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
