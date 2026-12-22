import { motion } from "motion/react";
import type { CSSProperties, ReactNode, Ref } from "react";
import { ruleEconomy } from "../../shared/board/index.js";
import {
  economyRule,
  type GameEvent,
  type PublicState,
  type Seat,
} from "../../shared/engine/index.js";
import { useLocale } from "../i18n.js";
import { money, PLAYER_COLORS, tileName } from "./board-display.js";
import "./Notice.css";

type Unaffordable = Extract<GameEvent, { type: "PurchaseUnaffordable" }>;
type Bankruptcy = Extract<GameEvent, { type: "PlayerBankrupt" }>;
type IslandTrip = Extract<GameEvent, { type: "SentToIsland" }>;
type Tint = { readonly layer: string; readonly seat: Seat };

/** The stage window: an irregular cloud over the board. */
const STAGE =
  "M118 122C150 62 262 74 332 64C424 50 522 42 612 58C706 70 756 132 738 232C728 300 746 360 690 404C600 444 222 446 120 412C60 382 72 302 80 242C86 182 88 150 118 122Z";
/**
 * Generated scenes (docs/CARD_ART.md): `buy-<seat>` and
 * `buyout-<buyer seat>-<owner seat>` for a purchase, `bankrupt` and `doubles`
 * for everyone.
 */
const SCENES = import.meta.glob<string>("./notice/*.webp", {
  eager: true,
  import: "default",
});
/** The scenes exist in the first four colours; the other seats tint one. */
const PAINTED_SEATS = 4;
/** The picture for these players, and the clothes to tint over it. */
function castScene(buyer: Seat, owner: Seat | null) {
  const tints: Tint[] = [];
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
/** The one seat whose colour the royal blue scenes already wear. */
const BLUE_SEAT: Seat = 1;
/** A scene painted once, in royal blue, and tinted for every other player. */
function SoloArt({
  scene,
  seat,
}: {
  scene: "bankrupt" | "doubles";
  seat: Seat;
}) {
  return (
    <NoticeStage
      scene={scene}
      tints={seat === BLUE_SEAT ? [] : [{ layer: `tint-${scene}`, seat }]}
    />
  );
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

/** A painted scene in its cloud. */
function NoticeStage({
  scene,
  tints,
  children,
}: {
  scene: string;
  tints: readonly Tint[];
  children?: ReactNode;
}) {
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
      <g clipPath="url(#notice-stage)">
        <image
          href={SCENES[`./notice/${scene}.webp`]}
          width="800"
          height="470"
          preserveAspectRatio="xMidYMid slice"
        />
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
      {children}
    </svg>
  );
}

/** A purchase scene, with the real price written on its blank sign. */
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
    <NoticeStage scene={scene} tints={tints}>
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
    </NoticeStage>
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
  kind: "notice" | "bankruptcy" | "doubles";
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

/**
 * A player is out: everyone sees who, that their creditor loses nothing, and
 * what is for sale again. A debt to the bank itself needs no such line.
 */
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
  const creditor = nameOf(event.creditor);
  const freed = previous.properties.filter(
    (property) => property.owner === event.seat,
  ).length;
  return (
    <NoticeDialog
      {...frame}
      kind="bankruptcy"
      seat={event.seat}
      art={<SoloArt scene="bankrupt" seat={event.seat} />}
      headline={
        own
          ? t("Vous êtes en faillite", "You are bankrupt")
          : t(`${name} est en faillite`, `${name} is bankrupt`)
      }
    >
      {creditor && event.writtenOff > 0 && (
        <>
          {t(
            `${creditor} reçoit tout : la banque paie les`,
            `${creditor} is paid in full: the bank covers the missing`,
          )}{" "}
          <strong>{money(event.writtenOff)}</strong>
          {t(" manquants", "")} ·{" "}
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

/** Three doubles in a row: everyone reads why the pawn leaves for the Island. */
export function DoublesNotice({
  event,
  state,
  own,
  ...frame
}: NoticeProps & {
  event: IslandTrip;
  state: PublicState;
  own: boolean;
}) {
  const { t } = useLocale();
  const name =
    state.players.find((player) => player.seat === event.seat)?.name ??
    t("Joueur", "Player");
  const fee = money(ruleEconomy(economyRule(state.config)).islandReleaseFee);
  return (
    <NoticeDialog
      {...frame}
      kind="doubles"
      seat={event.seat}
      art={<SoloArt scene="doubles" seat={event.seat} />}
      headline={
        own
          ? t(
              "Trois doubles de suite : direction l’Île paisible",
              "Three doubles in a row: off to the Island",
            )
          : t(
              `Trois doubles de suite : ${name} part sur l’Île paisible`,
              `Three doubles in a row: ${name} goes to the Island`,
            )
      }
    >
      {own
        ? t(
            `Votre tour s’arrête. Au prochain, un double ou ${fee} pour repartir.`,
            `Your turn ends. On the next one, roll doubles or pay ${fee} to leave.`,
          )
        : t(
            "Le troisième double ne fait pas avancer et termine le tour.",
            "The third double moves nobody and ends the turn.",
          )}
    </NoticeDialog>
  );
}
