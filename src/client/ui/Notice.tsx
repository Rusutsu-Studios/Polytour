import { motion } from "motion/react";
import type { CSSProperties, ReactNode, Ref } from "react";
import type {
  GameEvent,
  PublicState,
  Seat,
} from "../../shared/engine/index.js";
import { useLocale } from "../i18n.js";
import { money, PLAYER_COLORS, tileName } from "./board-display.js";
import "./Notice.css";

type Unaffordable = Extract<GameEvent, { type: "PurchaseUnaffordable" }>;
type Bankruptcy = Extract<GameEvent, { type: "PlayerBankrupt" }>;

/** The stage window: an irregular cloud over the board. */
const STAGE =
  "M118 122C150 62 262 74 332 64C424 50 522 42 612 58C706 70 756 132 738 232C728 300 746 360 690 404C600 444 222 446 120 412C60 382 72 302 80 242C86 182 88 150 118 122Z";
/**
 * Generated scenes (docs/CARD_ART.md), one per player colour:
 * `buy-<seat>` and `buyout-<buyer seat>-<owner seat>`.
 */
const SCENES = import.meta.glob<string>("./notice/*.webp", {
  eager: true,
  import: "default",
});
/** The scenes exist in the first four colours; the other seats tint one. */
const PAINTED_SEATS = 4;
/** The picture for these players, and the clothes to tint over it. */
function castScene(buyer: Seat, owner: Seat | null) {
  const tints: { layer: string; seat: Seat }[] = [];
  if (owner === null) {
    if (buyer >= PAINTED_SEATS) tints.push({ layer: "tint-buy", seat: buyer });
    return { scene: `buy-${buyer % PAINTED_SEATS}`, tints };
  }
  if (buyer >= PAINTED_SEATS) tints.push({ layer: "tint-buyer", seat: buyer });
  if (owner >= PAINTED_SEATS) tints.push({ layer: "tint-owner", seat: owner });
  const painted = buyer % PAINTED_SEATS;
  const other = owner % PAINTED_SEATS;
  // Two different seats may fall on one colour; a tinted one can take any.
  return painted !== other
    ? { scene: `buyout-${painted}-${other}`, tints }
    : buyer >= PAINTED_SEATS
      ? { scene: `buyout-${(other + 1) % PAINTED_SEATS}-${other}`, tints }
      : { scene: `buyout-${painted}-${(painted + 1) % PAINTED_SEATS}`, tints };
}
/** Turns a grey clothing layer, where plain cloth is 200, into one colour. */
function tintMatrix(color: string) {
  const row = (start: number) =>
    ((Number.parseInt(color.slice(start, start + 2), 16) / 200) * 1.1).toFixed(
      3,
    );
  return `${row(1)} 0 0 0 0 ${row(3)} 0 0 0 0 ${row(5)} 0 0 0 0 0 0 0 1 0`;
}
/**
 * Where each kind of scene holds its blank price sign: centre and width in the
 * 800 x 470 stage, where the image covers the stage.
 */
const SIGNS = {
  buy: { x: 532, y: 257, width: 236 },
  buyout: { x: 530, y: 265, width: 231 },
} as const;

/** The scene in its cloud, with the real price written on its blank sign. */
function NoticeArt({
  buyer,
  owner,
  price,
}: {
  buyer: Seat;
  owner: Seat | null;
  price: string;
}) {
  const { scene, tints } = castScene(buyer, owner);
  const sign = SIGNS[scene.startsWith("buyout") ? "buyout" : "buy"];
  return (
    <svg className="notice-art" viewBox="0 0 800 470" aria-hidden="true">
      <defs>
        <clipPath id="notice-stage">
          <path d={STAGE} />
        </clipPath>
        {tints.map(({ layer, seat }) => (
          <filter
            key={layer}
            id={layer}
            x="0"
            y="0"
            width="1"
            height="1"
            colorInterpolationFilters="sRGB"
          >
            <feColorMatrix values={tintMatrix(PLAYER_COLORS[seat])} />
          </filter>
        ))}
      </defs>
      <path d={STAGE} fill="#fffdf6" stroke="#fffdf6" strokeWidth="14" />
      <image
        href={SCENES[`./notice/${scene}.webp`]}
        width="800"
        height="470"
        preserveAspectRatio="xMidYMid slice"
        clipPath="url(#notice-stage)"
      />
      <g clipPath="url(#notice-stage)">
        {tints.map(({ layer }) => (
          <image
            key={layer}
            href={SCENES[`./notice/${layer}.webp`]}
            width="800"
            height="470"
            preserveAspectRatio="xMidYMid slice"
            filter={`url(#${layer})`}
          />
        ))}
      </g>
      <text
        x={sign.x}
        y={sign.y}
        textAnchor="middle"
        dominantBaseline="central"
        fontFamily="Trebuchet MS, Segoe UI, sans-serif"
        // About 0.6 em per character keeps "1,16 M" inside the sign too.
        fontSize={Math.min(sign.width / 4, (sign.width * 1.3) / price.length)}
        fontWeight="900"
        fill="#203c42"
      >
        {price}
      </text>
    </svg>
  );
}

type NoticeProps = {
  ref: Ref<HTMLDialogElement>;
  readingMs: number;
  reducedMotion: boolean;
  onDone: () => void;
};

/** The picture in its cloud, a paper banner under it and one way to go on. */
function NoticeDialog({
  ref,
  kind,
  seat,
  art,
  headline,
  children,
  readingMs,
  reducedMotion,
  onDone,
}: NoticeProps & {
  kind: "notice" | "bankruptcy";
  seat: Seat;
  art: ReactNode;
  headline: string;
  children: ReactNode;
}) {
  const { t } = useLocale();
  return (
    <dialog
      ref={ref}
      className="notice-dialog"
      data-moment={kind}
      aria-labelledby="notice-title"
      aria-describedby="notice-description"
      onKeyDown={(keyboard) => {
        if (keyboard.key === "Escape") keyboard.stopPropagation();
      }}
      onCancel={(cancel) => {
        cancel.preventDefault();
        onDone();
      }}
      style={{ "--notice-player": PLAYER_COLORS[seat] } as CSSProperties}
    >
      <motion.div
        className="notice-stage"
        initial={reducedMotion ? false : { opacity: 0, scale: 0.86, y: 30 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 300, damping: 24 }}
      >
        {art}
        <motion.div
          className="notice-banner"
          initial={reducedMotion ? false : { opacity: 0, y: 40, rotate: -2 }}
          animate={{ opacity: 1, y: 0, rotate: 0 }}
          transition={{
            delay: 0.12,
            type: "spring",
            stiffness: 380,
            damping: 26,
          }}
        >
          <div className="notice-paper">
            <h2 id="notice-title">{headline}</h2>
            <p id="notice-description">{children}</p>
            <div className="notice-reading" aria-hidden="true">
              <motion.i
                initial={{ scaleX: 1 }}
                animate={{ scaleX: 0 }}
                transition={{ duration: readingMs / 1000, ease: "linear" }}
              />
            </div>
          </div>
        </motion.div>
        <button type="button" className="notice-continue" onClick={onDone}>
          {t("Continuer", "Continue")} <span aria-hidden="true">↗</span>
        </button>
      </motion.div>
    </dialog>
  );
}

/** Everyone sees when a player cannot pay for the city they landed on. */
export default function PurchaseNotice({
  event,
  state,
  own,
  ...frame
}: NoticeProps & {
  event: Unaffordable;
  state: PublicState;
  /** The viewer is this player, so the notice says "you". */
  own: boolean;
}) {
  const { t } = useLocale();
  const player = state.players.find((entry) => entry.seat === event.seat);
  const name = player?.name ?? t("Joueur", "Player");
  const cash = player?.cash ?? 0;
  const city = tileName(event.tile, state.config);
  const buyout = event.purchase === "buyout";
  const owner =
    state.properties.find((property) => property.tile === event.tile)?.owner ??
    null;
  const verbFr = buyout ? "racheter" : "acheter";
  const verbEn = buyout ? "buy out" : "buy";
  return (
    <NoticeDialog
      {...frame}
      kind="notice"
      seat={event.seat}
      art={
        <NoticeArt
          buyer={event.seat}
          owner={buyout ? owner : null}
          price={money(event.price)}
        />
      }
      headline={
        own
          ? t(
              `Vous n’avez pas assez d’argent pour ${verbFr} ${city}`,
              `You don’t have enough money to ${verbEn} ${city}`,
            )
          : t(
              `${name} n’a pas assez d’argent pour ${verbFr} ${city}`,
              `${name} doesn’t have enough money to ${verbEn} ${city}`,
            )
      }
    >
      {buyout ? t("Rachat", "Buyout") : t("Prix", "Price")}{" "}
      <strong>{money(event.price)}</strong> · {t("Argent", "Cash")}{" "}
      <strong>{money(cash)}</strong>
    </NoticeDialog>
  );
}

/** A player is out: everyone sees who, their debt and what is for sale again. */
export function BankruptcyNotice({
  event,
  previous,
  own,
  ...frame
}: NoticeProps & {
  event: Bankruptcy;
  /** The table just before, while the player still owned their cities. */
  previous: PublicState;
  own: boolean;
}) {
  const { t } = useLocale();
  const nameOf = (seat: Seat | null) =>
    previous.players.find((player) => player.seat === seat)?.name;
  const name = nameOf(event.seat) ?? t("Joueur", "Player");
  const creditor = nameOf(event.creditor) ?? t("la banque", "the bank");
  const freed = previous.properties.filter(
    (property) => property.owner === event.seat,
  ).length;
  return (
    <NoticeDialog
      {...frame}
      kind="bankruptcy"
      seat={event.seat}
      art={<NoticeArt buyer={event.seat} owner={null} price="0" />}
      headline={
        own
          ? t("Vous êtes en faillite", "You are bankrupt")
          : t(`${name} est en faillite`, `${name} is bankrupt`)
      }
    >
      {event.writtenOff > 0 && (
        <>
          {t(`Il manquait à ${creditor}`, `Still owed to ${creditor}`)}{" "}
          <strong>{money(event.writtenOff)}</strong> ·{" "}
        </>
      )}
      {freed === 0
        ? t("Aucune propriété à reprendre", "No property left to take")
        : freed === 1
          ? t("1 propriété de nouveau libre", "1 property is free again")
          : t(
              `${freed} propriétés de nouveau libres`,
              `${freed} properties are free again`,
            )}
    </NoticeDialog>
  );
}
