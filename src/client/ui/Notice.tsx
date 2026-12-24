import type { ReactNode } from "react";
import { getBoard, ruleEconomy } from "../../shared/board/index.js";
import {
  economyRule,
  type GameEvent,
  type PublicState,
  type Seat,
} from "../../shared/engine/index.js";
import { translate, useLocale } from "../i18n.js";
import { money, tileName } from "./board-display.js";
import EventNote from "./EventNote.js";
import { PurchasePicture, SoloPicture } from "./NoticePicture.js";
import type { Mood } from "./PawnPortrait.js";
import Show, {
  ShowContinue,
  ShowDialog,
  ShowFact,
  ShowPlayer,
  ShowTitle,
  type ShowTone,
} from "./Show.js";
import "./Notice.css";

type Unaffordable = Extract<GameEvent, { type: "PurchaseUnaffordable" }>;
type Bankruptcy = Extract<GameEvent, { type: "PlayerBankrupt" }>;
type IslandTrip = Extract<GameEvent, { type: "SentToIsland" }>;

/** What every moment is given: how long it lasts and how to go on. */
type NoteProps = {
  readingMs: number;
  reducedMotion: boolean;
  onDone: () => void;
};
type StageProps = NoteProps & {
  /** The only player of this screen, so the notice says "you". */
  own: boolean;
  obscured: boolean;
};

const nameOf = (state: PublicState, seat: Seat | null) =>
  state.players.find((player) => player.seat === seat)?.name;

/** A painted scene on the stage, with one sentence and what it means. */
function NoticeShow({
  kind,
  tone,
  art,
  player,
  title,
  children,
  obscured,
  readingMs,
  reducedMotion,
  onDone,
}: NoteProps & {
  kind: "notice" | "bankruptcy" | "doubles";
  tone: ShowTone;
  art: ReactNode;
  player?: ReactNode;
  title: string;
  children: ReactNode;
  obscured: boolean;
}) {
  const { t } = useLocale();
  return (
    <ShowDialog
      className="notice-dialog"
      obscured={obscured}
      onDone={onDone}
      data-moment={kind}
      aria-labelledby="notice-title"
      aria-describedby="notice-description"
    >
      <Show tone={tone} reducedMotion={reducedMotion} art={art}>
        {player}
        <ShowTitle
          id="notice-title"
          size="sentence"
          reducedMotion={reducedMotion}
        >
          {title}
        </ShowTitle>
        {children}
        <ShowContinue readingMs={readingMs} onClick={onDone}>
          {t("Continuer", "Continue")}
        </ShowContinue>
      </Show>
    </ShowDialog>
  );
}

function Face({
  seat,
  state,
  mood,
}: {
  seat: Seat;
  state: PublicState;
  mood: Mood;
}) {
  return (
    <ShowPlayer seat={seat} name={nameOf(state, seat) ?? ""} mood={mood}>
      {null}
    </ShowPlayer>
  );
}

/** What a refusal says and shows, on the stage as on a note. */
function readPurchase(
  event: Unaffordable,
  state: PublicState,
  own: boolean,
  close = false,
) {
  const name = nameOf(state, event.seat) ?? translate("Joueur", "Player");
  const city = tileName(event.tile, state.config);
  const buyout = event.purchase === "buyout";
  const verbFr = buyout ? "racheter" : "acheter";
  const verbEn = buyout ? "buy out" : "buy";
  const owner =
    state.properties.find((entry) => entry.tile === event.tile)?.owner ?? null;
  return {
    buyout,
    title: own
      ? translate(
          `Vous n’avez pas assez d’argent pour ${verbFr} ${city}`,
          `You don’t have enough money to ${verbEn} ${city}`,
        )
      : translate(
          `${name} n’a pas assez d’argent pour ${verbFr} ${city}`,
          `${name} doesn’t have enough money to ${verbEn} ${city}`,
        ),
    art: (
      <PurchasePicture
        buyer={event.seat}
        owner={buyout ? owner : null}
        beach={getBoard(state.config)[event.tile].kind === "resort"}
        price={money(event.price)}
        close={close}
      />
    ),
  };
}

/** You cannot pay for the city you landed on. */
export default function PurchaseNotice({
  event,
  state,
  own,
  ...frame
}: StageProps & { event: Unaffordable; state: PublicState }) {
  const { t } = useLocale();
  const { buyout, title, art } = readPurchase(event, state, own);
  const cash =
    state.players.find((player) => player.seat === event.seat)?.cash ?? 0;
  return (
    <NoticeShow {...frame} kind="notice" tone="plain" art={art} title={title}>
      <p id="notice-description" className="show-fact notice-sums">
        <span>
          {buyout ? t("Rachat", "Buyout") : t("Prix", "Price")}{" "}
          <strong>{money(event.price)}</strong>
        </span>
        <span className="sr-only"> · </span>
        <span data-short="true">
          {t("Argent", "Cash")} <strong>{money(cash)}</strong>
        </span>
      </p>
    </NoticeShow>
  );
}

/** The same refusal for somebody else: one sentence beside the picture. */
export function PurchaseNote({
  event,
  state,
  ...note
}: NoteProps & { event: Unaffordable; state: PublicState }) {
  useLocale();
  const { title, art } = readPurchase(event, state, false, true);
  return (
    <EventNote
      {...note}
      seat={event.seat}
      tone="plain"
      moment="notice"
      title={<h2 id="notice-title">{title}</h2>}
      art={art}
    />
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
}: StageProps & {
  event: Bankruptcy;
  /** The table just before, while the player still owned their cities. */
  previous: PublicState;
}) {
  const { t } = useLocale();
  const name = nameOf(previous, event.seat) ?? t("Joueur", "Player");
  const creditor = nameOf(previous, event.creditor);
  const debt = money(event.writtenOff);
  const freed = previous.properties.filter(
    (property) => property.owner === event.seat,
  ).length;
  return (
    <NoticeShow
      {...frame}
      kind="bankruptcy"
      tone="bad"
      art={<SoloPicture scene="bankrupt" seat={event.seat} />}
      player={<Face seat={event.seat} state={previous} mood="dizzy" />}
      title={
        own
          ? t("Vous êtes en faillite", "You are bankrupt")
          : t(`${name} est en faillite`, `${name} is bankrupt`)
      }
    >
      <ShowFact id="notice-description">
        {[
          creditor &&
            event.writtenOff > 0 &&
            t(
              `${creditor} reçoit tout : la banque paie les ${debt} manquants.`,
              `${creditor} is paid in full: the bank covers the missing ${debt}.`,
            ),
          freed === 0
            ? t("Aucune propriété à reprendre.", "No property left to take.")
            : freed === 1
              ? t("1 propriété de nouveau libre.", "1 property is free again.")
              : t(
                  `${freed} propriétés de nouveau libres.`,
                  `${freed} properties are free again.`,
                ),
        ]
          .filter(Boolean)
          .join(" ")}
      </ShowFact>
    </NoticeShow>
  );
}

/** Three doubles in a row: read why the pawn leaves for the Island. */
export function DoublesNotice({
  event,
  state,
  own,
  ...frame
}: StageProps & { event: IslandTrip; state: PublicState }) {
  const { t } = useLocale();
  const name = nameOf(state, event.seat) ?? t("Joueur", "Player");
  const fee = money(ruleEconomy(economyRule(state.config)).islandReleaseFee);
  return (
    <NoticeShow
      {...frame}
      kind="doubles"
      tone="bad"
      art={<SoloPicture scene="doubles" seat={event.seat} />}
      title={
        own
          ? t(
              "Trois doubles de suite\u00a0: direction l’Île paisible",
              "Three doubles in a row: off to the Island",
            )
          : t(
              `Trois doubles de suite\u00a0: ${name} part sur l’Île paisible`,
              `Three doubles in a row: ${name} goes to the Island`,
            )
      }
    >
      <ShowFact id="notice-description">
        {own
          ? t(
              `Vous n’avancez pas et votre tour s’arrête. Au prochain, un double ou ${fee} pour repartir.`,
              `You do not move and your turn ends. On the next one, doubles or ${fee} to leave.`,
            )
          : t(
              `Le pion n’avance pas et le tour s’arrête. Au prochain, un double ou ${fee} pour repartir.`,
              `The pawn does not move and the turn ends. On the next one, doubles or ${fee} to leave.`,
            )}
      </ShowFact>
    </NoticeShow>
  );
}

/** The same trip for somebody else. */
export function DoublesNote({
  event,
  state,
  ...note
}: NoteProps & { event: IslandTrip; state: PublicState }) {
  const { t } = useLocale();
  const name = nameOf(state, event.seat) ?? t("Joueur", "Player");
  return (
    <EventNote
      {...note}
      seat={event.seat}
      tone="bad"
      moment="notice"
      title={
        <h2 id="notice-title">
          {t(
            `Trois doubles de suite\u00a0: ${name} part sur l’Île paisible`,
            `Three doubles in a row: ${name} goes to the Island`,
          )}
        </h2>
      }
      art={<SoloPicture scene="doubles" seat={event.seat} close />}
    >
      <p id="notice-description">
        {t(
          "Le pion n’avance pas, le tour s’arrête.",
          "The pawn does not move, the turn ends.",
        )}
      </p>
    </EventNote>
  );
}
