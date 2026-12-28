import type { ReactNode } from "react";
import { getBoard, ruleEconomy } from "../../shared/board/index.js";
import {
  economyRule,
  type GameEvent,
  type PublicState,
  type Seat,
} from "../../shared/engine/index.js";
import { en, translate, useLocale } from "../i18n.js";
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

type Unaffordable = Extract<GameEvent, { type: "PurchaseUnaffordable" }>;
type Bankruptcy = Extract<GameEvent, { type: "PlayerBankrupt" }>;
type IslandTrip = Extract<GameEvent, { type: "SentToIsland" }>;

/** What every moment is given: how long it lasts and how to go on. */
type NoteProps = {
  readingMs: number;
  reducedMotion: boolean;
  onDone: () => void;
};
export type StageProps = NoteProps & {
  /** The only player of this screen, so the notice says "you". */
  own: boolean;
  obscured: boolean;
};

const nameOf = (state: PublicState, seat: Seat | null) =>
  state.players.find((player) => player.seat === seat)?.name;

/** A painted scene on the stage, with one sentence and what it means. */
export function NoticeShow({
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
  kind: "bankruptcy" | "doubles" | "choice";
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

/**
 * A purchase out of reach changes nothing for the table: a note beside the
 * medallion of whoever cannot pay, for them as for the others.
 */
export function PurchaseNote({
  event,
  state,
  own,
  ...note
}: NoteProps & { own: boolean; event: Unaffordable; state: PublicState }) {
  const { t } = useLocale();
  const player = state.players.find((entry) => entry.seat === event.seat);
  const name = player?.name ?? t("Joueur", "Player");
  const city = tileName(event.tile, state.config);
  const buyout = event.purchase === "buyout";
  const owner =
    state.properties.find((entry) => entry.tile === event.tile)?.owner ?? null;
  const missing = event.price - (player?.cash ?? 0);
  return (
    <EventNote
      {...note}
      seat={event.seat}
      tone="plain"
      moment="notice"
      title={
        <h2 id="notice-title">
          {own
            ? buyout
              ? t(
                  `Vous n’avez pas assez d’argent pour racheter ${city}`,
                  en`You don’t have enough money to buy out ${city}`,
                )
              : t(
                  `Vous n’avez pas assez d’argent pour acheter ${city}`,
                  en`You don’t have enough money to buy ${city}`,
                )
            : buyout
              ? t(
                  `${name} n’a pas assez d’argent pour racheter ${city}`,
                  en`${name} doesn’t have enough money to buy out ${city}`,
                )
              : t(
                  `${name} n’a pas assez d’argent pour acheter ${city}`,
                  en`${name} doesn’t have enough money to buy ${city}`,
                )}
        </h2>
      }
      art={
        <PurchasePicture
          buyer={event.seat}
          owner={buyout ? owner : null}
          beach={getBoard(state.config)[event.tile].kind === "resort"}
        />
      }
    >
      {own && missing > 0 && (
        <p id="notice-description">
          {t(
            `Il vous manque ${money(missing)}.`,
            en`You are ${money(missing)} short.`,
          )}
        </p>
      )}
    </EventNote>
  );
}

/** What the player who was owed money gets; older rooms pay them in full. */
function creditorShare({ debt, writtenOff }: Bankruptcy, creditor: string) {
  if (debt)
    return debt.paid > 0
      ? translate(
          `${creditor} reçoit ce qui reste : ${money(debt.paid)} sur ${money(debt.owed)}.`,
          en`${creditor} gets what is left: ${money(debt.paid)} of ${money(debt.owed)}.`,
        )
      : translate(
          `Il ne reste rien pour ${creditor}.`,
          en`Nothing is left for ${creditor}.`,
        );
  return writtenOff > 0
    ? translate(
        `${creditor} reçoit tout : la banque paie les ${money(writtenOff)} manquants.`,
        en`${creditor} is paid in full: the bank covers the missing ${money(writtenOff)}.`,
      )
    : null;
}

/**
 * A player is out: everyone sees who, what their creditor gets, and what is for
 * sale again. A debt to the bank itself needs no such line.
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
          : t(`${name} est en faillite`, en`${name} is bankrupt`)
      }
    >
      <ShowFact id="notice-description">
        {[
          creditor && creditorShare(event, creditor),
          freed === 0
            ? t("Aucune propriété à reprendre.", "No property left to take.")
            : freed === 1
              ? t("1 propriété de nouveau libre.", "1 property is free again.")
              : t(
                  `${freed}\u00a0propriétés de nouveau libres.`,
                  en`${freed}\u00a0properties are free again.`,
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
              en`Three doubles in a row: ${name} goes to the Island`,
            )
      }
    >
      <ShowFact id="notice-description">
        {own
          ? t(
              `Vous n’avancez pas et votre tour s’arrête. Au prochain, un double ou ${fee} pour repartir.`,
              en`You do not move and your turn ends. On the next one, doubles or ${fee} to leave.`,
            )
          : t(
              "Le pion n’avance pas, le tour s’arrête.",
              "The pawn does not move and the turn ends.",
            )}
      </ShowFact>
    </NoticeShow>
  );
}
