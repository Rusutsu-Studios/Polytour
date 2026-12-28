import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { getBoard } from "../../../shared/board/index.js";
import {
  type Action,
  actionCost,
  boardRule,
  championshipCost,
  getProperty,
  isLegalAction,
  legalActions,
  nextChampionship,
  type PublicState,
  previewPropertyRent,
  propertyRefund,
  propertyRent,
  rentCardPayment,
  type Seat,
} from "../../../shared/engine/index.js";
import { useDirector } from "../../director/director.js";
import { en, useLocale } from "../../i18n.js";
import ActionButton from "../ActionButton.js";
import {
  levelName,
  money,
  PLAYER_COLORS,
  playerStyle,
  tileColor,
  tileName,
  tilePrice,
} from "../board-display.js";
import { type BoardPickAction, boardPickActions } from "../board-pick.js";
import CardArt from "../CardArt.js";
import CityIllustration from "../CityIllustration.js";
import { describeChanceCard } from "../chance-display.js";
import DecisionTimer from "../DecisionTimer.js";
import {
  actionKey,
  actionLabel,
  confirmLabel,
  pickConfirmLabel,
  pickDetail,
  settledSale,
} from "../decision-copy.js";
import {
  championshipCopy,
  decisionHeading,
  decisionLedger,
  ISLAND_WAYS,
  type LedgerLine,
  levelSteps,
  lockedIslandReason,
  lockedLevelReason,
  ruleCap,
  type TrayPending,
} from "../decision-options.js";
import { buildShortfall } from "../decision-shortfall.js";
import Icon from "../Icon.js";
import { PickLedger } from "../PickStrip.js";
import PlayerAvatar from "../PlayerAvatar.js";
import PriceLabel from "../PriceLabel.js";
import RentEffects from "../RentEffects.js";
import RollButton from "../RollButton.js";
import { rentEffects } from "../rent-effects.js";
import SpaceArt from "../SpaceArt.js";
import {
  saleAction,
  saleRefund,
  sellsTogether,
  toggleSale,
} from "../sale-selection.js";
import { useLasting } from "../useLasting.js";
import type { Choice } from "./choice.js";
import { tileGroups } from "./tile-groups.js";

type Shared = {
  state: PublicState;
  seat: Seat;
  /** Puts the player's name first when several people share this phone. */
  named: (text: string) => string;
  countdown: number;
  blocked: boolean;
  /** What the room asks meanwhile. */
  question: ReactNode;
  act: (action: Action) => void;
};

/**
 * Whatever this player has to answer now, without a board to click: the roll,
 * the options to read, a list of places, or a sale. The rules and the words are
 * those of the board's own trays.
 */
export default function ControllerDecision({
  choice,
  onChoice,
  ...shared
}: Shared & { choice: Choice; onChoice: (choice: Choice) => void }) {
  const { state, seat, blocked, act } = shared;
  const pending = state.pending;
  // The engine has the last word: a stale screen sends nothing.
  const answer = (action: Action | undefined) => {
    if (action && !blocked && isLegalAction(state, seat, action)) act(action);
  };
  const props = { ...shared, act: answer };
  switch (pending?.kind) {
    case undefined:
    case "roll":
      return <Roll {...props} />;
    case "buy":
    case "build":
    case "buyout":
    case "island":
    case "rent-card":
      return (
        <Options
          {...props}
          pending={pending}
          chosen={choice.action}
          onChoose={(action) => onChoice({ action, tiles: [] })}
        />
      );
    case "travel":
    case "host":
    case "card-target":
      return (
        <Places
          {...props}
          pending={pending}
          picked={choice.tiles[0]}
          onPick={(tile) => onChoice({ tiles: [tile] })}
        />
      );
    case "sell":
      return (
        <Sale
          {...props}
          tiles={choice.tiles}
          onTiles={(tiles) => onChoice({ tiles })}
        />
      );
  }
}

function useWaitReason() {
  const { t } = useLocale();
  return t(
    "Attendez la fin de l’action ou la reconnexion au serveur.",
    "Wait for the current action to finish or for the server to reconnect.",
  );
}

/** The sheet every decision stands on, its answers within reach of the thumb. */
function Sheet({
  kind,
  title,
  tone,
  countdown,
  question,
  children,
  answers,
}: {
  kind: string;
  title: string;
  tone?: "loss" | "gain";
  countdown: number;
  question: ReactNode;
  children: ReactNode;
  answers: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  // Someone who uses a screen reader hears what is asked as it appears.
  useLayoutEffect(() => {
    if (!document.querySelector("dialog[open]"))
      heading.current?.focus({ preventScroll: true });
  }, []);
  return (
    <section
      className="ctl-sheet"
      data-kind={kind}
      data-tone={tone}
      aria-labelledby="ctl-decision-title"
    >
      <header className="ctl-sheet-head">
        <h2 id="ctl-decision-title" ref={heading} tabIndex={-1}>
          {title}
        </h2>
        <DecisionTimer seconds={countdown} />
      </header>
      {question && <div className="ctl-question">{question}</div>}
      <div className="ctl-sheet-body">{children}</div>
      <footer className="ctl-answers">{answers}</footer>
    </section>
  );
}

/** The answer that ends the decision. It says so when the room is slow. */
function Confirm({
  label,
  empty,
  blocked,
  refusal = false,
  onClick,
}: {
  /** Missing until something is chosen. */
  label: string | undefined;
  empty: string;
  blocked: boolean;
  /** Passing is the only answer left: the main one, but no prize. */
  refusal?: boolean;
  onClick: () => void;
}) {
  const { t } = useLocale();
  const reason = useWaitReason();
  const waited = useLasting(blocked);
  return (
    <ActionButton
      type="button"
      className="button primary ctl-confirm"
      data-refusal={refusal || undefined}
      disabled={label === undefined}
      disabledReason={empty}
      waiting={blocked}
      waitingReason={reason}
      onClick={onClick}
    >
      {waited ? (
        <>
          <span className="spinner" />
          {t("Veuillez patienter…", "Please wait…")}
        </>
      ) : (
        <PriceLabel text={label ?? empty} />
      )}
    </ActionButton>
  );
}

function Refuse({
  label,
  blocked,
  onClick,
}: {
  label: string;
  blocked: boolean;
  onClick: () => void;
}) {
  const reason = useWaitReason();
  return (
    <ActionButton
      type="button"
      className="button quiet ctl-refuse"
      waiting={blocked}
      waitingReason={reason}
      onClick={onClick}
    >
      <PriceLabel text={label} />
    </ActionButton>
  );
}

function Ledger({ lines }: { lines: readonly LedgerLine[] }) {
  return (
    <dl className="ctl-ledger">
      {lines.map(({ label, amount, balance, loss }) => (
        <div key={label} data-balance={balance} data-loss={loss || undefined}>
          <dt>{label}</dt>
          <dd>{amount}</dd>
        </div>
      ))}
    </dl>
  );
}

/** One line to choose: its picture, what it is, what it costs. */
export function ChoiceRow({
  art,
  title,
  detail,
  price,
  label,
  chosen,
  locked,
  blocked,
  several = false,
  style,
  onClick,
}: {
  art: ReactNode;
  title: string;
  detail?: ReactNode;
  price?: ReactNode;
  /** What is read aloud, when the pieces would not make a sentence. */
  label?: string;
  chosen: boolean;
  /** Why it cannot be chosen now; it stays in the list. */
  locked?: string;
  blocked: boolean;
  /** Several can be chosen together: a box, not a bullet. */
  several?: boolean;
  style?: CSSProperties;
  onClick: () => void;
}) {
  const reason = useWaitReason();
  return (
    <li>
      <ActionButton
        type="button"
        className="ctl-choice"
        style={style}
        aria-pressed={locked === undefined ? chosen : undefined}
        aria-label={label}
        data-locked={locked !== undefined || undefined}
        disabled={locked !== undefined}
        disabledReason={locked}
        waiting={blocked}
        waitingReason={reason}
        onClick={onClick}
      >
        <span className="ctl-choice-art" aria-hidden="true">
          {art}
        </span>
        <span className="ctl-choice-text">
          <strong>{title}</strong>
          {(locked ?? detail) && <small>{locked ?? detail}</small>}
        </span>
        {price}
        <span
          className="ctl-choice-mark"
          data-several={several || undefined}
          aria-hidden="true"
        >
          {locked !== undefined ? (
            <Icon name="lock" size={16} />
          ) : (
            chosen && <Icon name="check" size={18} />
          )}
        </span>
      </ActionButton>
    </li>
  );
}

function Roll({
  state,
  seat,
  named,
  countdown,
  blocked,
  question,
  act,
}: Shared) {
  const { t } = useLocale();
  const { reducedMotion } = useDirector();
  const reason = useWaitReason();
  const [title] = decisionHeading(state, null);
  const again =
    state.pending?.kind === "roll" ? state.pending.again : undefined;
  return (
    <section
      className="ctl-roll"
      data-kind="roll"
      aria-labelledby="ctl-decision-title"
    >
      <h2
        id="ctl-decision-title"
        className={again ? "toy-tag ctl-again" : "stroked"}
      >
        {named(title)}
      </h2>
      {question}
      <RollButton
        seat={seat}
        label={t("Lancer les dés", "Roll the dice")}
        blocked={blocked}
        blockedReason={reason}
        onRoll={(power) =>
          act(power === undefined ? { type: "Roll" } : { type: "Roll", power })
        }
      />
      <div className="ctl-roll-foot">
        {state.pending && <DecisionTimer seconds={countdown} />}
        {!reducedMotion && (
          <p>{t("Maintenez pour lancer plus fort", "Hold to throw harder")}</p>
        )}
      </div>
    </section>
  );
}

/** Buy, build, buy out, leave the island, pay a rent: one option among a few. */
function Options({
  state,
  pending,
  seat,
  named,
  countdown,
  blocked,
  question,
  act,
  chosen,
  onChoose,
}: Shared & {
  pending: TrayPending;
  chosen: string | undefined;
  onChoose: (action: string) => void;
}) {
  const { t } = useLocale();
  const actions = legalActions(state, seat);
  const decline = actions.find((action) => action.type === "Decline");
  // Not even the next level fits the budget: passing is the only answer left.
  const shortfall = buildShortfall(state);
  const selected =
    actions.find((action) => actionKey(action) === chosen) ??
    (shortfall
      ? decline
      : (actions.find((action) => action.type !== "Decline") ?? decline));
  const [title, description] = decisionHeading(state, shortfall);
  const tile = "tile" in pending ? pending.tile : null;
  const property = tile === null ? undefined : getProperty(state, tile);
  const owner =
    property?.owner != null
      ? state.players.find((each) => each.seat === property.owner)
      : undefined;
  const construction = pending.kind === "buy" || pending.kind === "build";
  const level =
    selected && "level" in selected
      ? selected.level
      : (shortfall?.level ?? property?.level ?? 0);
  const cap = ruleCap(state, pending, seat);
  const steps = levelSteps(state, pending, seat, actions);
  const cards = actions.filter((action) => action.type === "UseRentCard");
  const is = (action: Action) =>
    selected !== undefined && actionKey(selected) === actionKey(action);
  const effects =
    tile !== null && pending.kind !== "rent-card"
      ? rentEffects(state, tile, seat, level)
      : [];
  return (
    <Sheet
      kind={pending.kind}
      title={named(title)}
      tone={shortfall ? "loss" : undefined}
      countdown={countdown}
      question={question}
      answers={
        <>
          {decline && !shortfall && (
            <Refuse
              label={actionLabel(decline, state)}
              blocked={blocked}
              onClick={() => act(decline)}
            />
          )}
          <Confirm
            label={selected && confirmLabel(selected, state)}
            empty={t("Choisir une option", "Choose an option")}
            blocked={blocked}
            refusal={selected?.type === "Decline"}
            onClick={() => selected && act(selected)}
          />
        </>
      }
    >
      {tile !== null && (
        <div
          className="ctl-city"
          style={{ "--accent": tileColor(tile, state.config) } as CSSProperties}
        >
          <span className="ctl-city-art" key={level} aria-hidden="true">
            <CityIllustration
              tile={tile}
              boardRule={boardRule(state.config)}
              level={level}
              color={PLAYER_COLORS[construction ? seat : (owner?.seat ?? seat)]}
            />
          </span>
          <div>
            <strong>{tileName(tile, state.config)}</strong>
            <span>
              {shortfall
                ? t(
                    `Prochain niveau : ${levelName(shortfall.level)}`,
                    en`Next level: ${levelName(shortfall.level)}`,
                  )
                : getBoard(state.config)[tile].kind === "resort"
                  ? t("Plage", "Beach")
                  : levelName(level)}
              {owner &&
                !construction &&
                t(` · à ${owner.name}`, en` · owned by ${owner.name}`)}
            </span>
            <RentEffects effects={effects} />
          </div>
        </div>
      )}
      {pending.kind === "buyout" && owner && (
        <div className="ctl-transfer" aria-hidden="true">
          <PlayerAvatar seat={owner.seat} mood="sad" />
          <Icon name="arrow" size={30} />
          <PlayerAvatar seat={seat} mood="joy" />
        </div>
      )}
      {description && <p className="ctl-note">{description}</p>}
      {steps.length > 0 && (
        <ul
          className="ctl-choices ctl-ways"
          aria-label={t("Choisir une construction", "Choose a building level")}
        >
          {steps.map(({ action, legal }) => {
            const rent =
              tile === null
                ? 0
                : previewPropertyRent(state, tile, seat, action.level);
            return (
              <ChoiceRow
                key={actionKey(action)}
                art={
                  tile !== null && (
                    <CityIllustration
                      tile={tile}
                      boardRule={boardRule(state.config)}
                      level={action.level}
                      color={PLAYER_COLORS[seat]}
                    />
                  )
                }
                title={levelName(action.level)}
                detail={<RentFact amount={rent} />}
                price={
                  <b className="price-tag">
                    {money(actionCost(state, action))}
                  </b>
                }
                label={
                  legal
                    ? t(
                        `${actionLabel(action, state)} · loyer futur ${money(rent)}`,
                        en`${actionLabel(action, state)} · future rent ${money(rent)}`,
                      )
                    : `${levelName(action.level)} · ${lockedLevelReason(state, action.level, cap)}`
                }
                chosen={is(action)}
                locked={
                  legal
                    ? undefined
                    : lockedLevelReason(state, action.level, cap)
                }
                blocked={blocked}
                onClick={() => onChoose(actionKey(action))}
              />
            );
          })}
        </ul>
      )}
      {pending.kind === "island" && (
        <ul
          className="ctl-choices ctl-ways"
          aria-label={t(
            "Choisir comment quitter l’île",
            "Choose how to leave the Island",
          )}
        >
          {ISLAND_WAYS.map(({ action, art }) => {
            const legal = actions.some(
              (each) => actionKey(each) === actionKey(action),
            );
            const [name, price] = splitPrice(actionLabel(action, state));
            return (
              <ChoiceRow
                key={actionKey(action)}
                art={<SpaceArt kind={art} />}
                title={name}
                price={price && <b className="price-tag">{price}</b>}
                chosen={is(action)}
                locked={
                  legal ? undefined : lockedIslandReason(state, seat, action)
                }
                blocked={blocked}
                onClick={() => onChoose(actionKey(action))}
              />
            );
          })}
        </ul>
      )}
      {pending.kind === "rent-card" && cards.length > 0 && (
        <ul
          className="ctl-choices ctl-ways"
          aria-label={t("Choisir une action", "Choose an action")}
        >
          {cards.map((action) => (
            <ChoiceRow
              key={actionKey(action)}
              art={<CardArt card={action.card} />}
              title={actionLabel(action, state)}
              detail={describeChanceCard(action.card, state.config).short}
              price={
                <RentPrice
                  amount={rentCardPayment(pending.amount, action.card)}
                />
              }
              chosen={is(action)}
              blocked={blocked}
              onClick={() => onChoose(actionKey(action))}
            />
          ))}
        </ul>
      )}
      <Ledger lines={decisionLedger(state, pending, seat, selected, level)} />
    </Sheet>
  );
}

/** "Payer la traversée · 200 k": the words, then what they cost. */
function splitPrice(text: string): [string, string | undefined] {
  const cut = text.lastIndexOf(" · ");
  return cut < 0
    ? [text, undefined]
    : [text.slice(0, cut), text.slice(cut + 3)];
}

function RentPrice({ amount }: { amount: number }) {
  const { t } = useLocale();
  return (
    <b className="price-tag" data-free={amount === 0 || undefined}>
      {amount > 0 ? money(amount) : t("gratuit", "free")}
    </b>
  );
}

/** What a place looks like in a list: the block of a city, or its own picture. */
export function PlaceArt({
  state,
  tile,
}: {
  state: PublicState;
  tile: number;
}) {
  const space = getBoard(state.config)[tile];
  if (space.kind !== "city" && space.kind !== "resort")
    return <SpaceArt kind={space.kind} />;
  const property = getProperty(state, tile);
  return (
    <CityIllustration
      tile={tile}
      boardRule={boardRule(state.config)}
      level={property?.level ?? 0}
      color={PLAYER_COLORS[property?.owner ?? 0]}
      free={property?.owner == null}
    />
  );
}

/** Travel, championship and card targets: the board becomes a list. */
function Places({
  state,
  pending,
  seat,
  named,
  countdown,
  blocked,
  question,
  act,
  picked: pickedTile,
  onPick,
}: Shared & {
  pending: Extract<
    NonNullable<PublicState["pending"]>,
    { kind: "travel" | "host" | "card-target" }
  >;
  picked: number | undefined;
  onPick: (tile: number) => void;
}) {
  const { t } = useLocale();
  const actions = legalActions(state, seat);
  const roll = actions.find((action) => action.type === "Roll");
  const decline = actions.find((action) => action.type === "Decline");
  const choices = boardPickActions(state, seat);
  const picked = choices.find((action) => action.tile === pickedTile);
  const [title, description] = decisionHeading(state, null);
  const travel = pending.kind === "travel";
  const stuck = travel && choices.length === 0;
  const note = stuck
    ? t(
        `Il faut ${money(pending.fee)} pour voyager. Lancez les dés pour continuer.`,
        en`Travel costs ${money(pending.fee)}. Roll the dice to continue.`,
      )
    : travel
      ? t(
          `Voyagez où vous voulez pour ${money(pending.fee)}, ou lancez les dés.`,
          en`Travel anywhere for ${money(pending.fee)}, or roll the dice.`,
        )
      : pending.kind === "host"
        ? decline
          ? championshipCopy(state)
          : t(
              "Choisissez la ville qui accueille le championnat : son loyer augmente.",
              "Choose the city that hosts the championship: its rent goes up.",
            )
        : description;
  const roller = roll && (
    <Refuse
      label={t("Lancer les dés", "Roll the dice")}
      blocked={blocked}
      onClick={() => act(roll)}
    />
  );
  return (
    <Sheet
      kind={pending.kind}
      title={named(title)}
      countdown={countdown}
      question={question}
      answers={
        <>
          {picked && (
            <div className="ctl-picked" role="status">
              <PickLedger state={state} seat={seat} picked={picked} />
            </div>
          )}
          {!stuck && roller}
          {decline && (
            <Refuse
              label={actionLabel(decline, state)}
              blocked={blocked}
              onClick={() => act(decline)}
            />
          )}
          {stuck && roll ? (
            <Confirm
              label={t("Lancer les dés", "Roll the dice")}
              empty=""
              blocked={blocked}
              onClick={() => act(roll)}
            />
          ) : (
            <Confirm
              label={picked && pickConfirmLabel(picked, state)}
              empty={t("Choisissez dans la liste", "Choose from the list")}
              blocked={blocked}
              onClick={() => picked && act(picked)}
            />
          )}
        </>
      }
    >
      <div className="ctl-lead">
        <span className="ctl-lead-art" aria-hidden="true">
          {pending.kind === "card-target" ? (
            <CardArt card={pending.card} />
          ) : (
            <SpaceArt kind={travel ? "world-tour" : "championship"} />
          )}
        </span>
        <p>{note}</p>
      </div>
      <PlaceGroups
        state={state}
        seat={seat}
        tiles={choices.map((action) => action.tile)}
        row={(tile) => {
          const action = choices.find((each) => each.tile === tile);
          if (!action) return null;
          const facts = placeFacts(state, seat, action);
          return (
            <ChoiceRow
              key={tile}
              style={
                { "--accent": tileColor(tile, state.config) } as CSSProperties
              }
              art={<PlaceArt state={state} tile={tile} />}
              title={tileName(tile, state.config)}
              detail={facts.detail}
              price={facts.price}
              chosen={tile === picked?.tile}
              blocked={blocked}
              onClick={() => onPick(tile)}
            />
          );
        }}
      />
    </Sheet>
  );
}

/** What a place would give or cost for this decision, in a few words. */
function placeFacts(
  state: PublicState,
  seat: Seat,
  action: BoardPickAction,
): { detail: ReactNode; price?: ReactNode } {
  const { tile } = action;
  const property = getProperty(state, tile);
  if (!property) return { detail: pickDetail(action, state) };
  if (action.type === "ChooseHost") {
    const next = nextChampionship(state, tile);
    return {
      detail: (
        <RentFact
          amount={propertyRent(state, tile)}
          next={propertyRent({ ...state, championshipHost: next }, tile)}
        />
      ),
      price: <RentPrice amount={championshipCost(state, tile)} />,
    };
  }
  if (property.owner === null)
    return {
      detail: <RentFact amount={previewPropertyRent(state, tile, seat, 0)} />,
      price: <b className="price-tag">{money(tilePrice(tile, state) ?? 0)}</b>,
    };
  return {
    detail: (
      <>
        {getBoard(state.config)[tile].kind === "city" && (
          <span>{levelName(property.level)}</span>
        )}
        <RentFact amount={propertyRent(state, tile)} />
      </>
    ),
  };
}

/** "Loyer 50 k", kept on one line; then what it becomes. */
function RentFact({ amount, next }: { amount: number; next?: number }) {
  const { t } = useLocale();
  return (
    <span className="ctl-rent">
      {t("Loyer", "Rent")} <b>{money(amount)}</b>
      {next !== undefined && (
        <>
          {" → "}
          <b>{money(next)}</b>
        </>
      )}
    </span>
  );
}

/** Places under the name of their owner, in the order one looks for them. */
function PlaceGroups({
  state,
  seat,
  tiles,
  row,
}: {
  state: PublicState;
  seat: Seat;
  tiles: readonly number[];
  row: (tile: number) => ReactNode;
}) {
  const { t } = useLocale();
  const groups = tileGroups(state, seat, tiles);
  return groups.map(({ key, owner, special, tiles: list }) => {
    const name = special
      ? t("Autres cases", "Other spaces")
      : owner === null
        ? t("Libres", "Unowned")
        : owner === seat
          ? t("À vous", "Yours")
          : (state.players.find((player) => player.seat === owner)?.name ?? "");
    return (
      <section
        key={key}
        className="ctl-group"
        aria-label={name}
        style={owner === null ? undefined : playerStyle(owner)}
      >
        {/* Alone, a heading would only repeat what is asked. */}
        {groups.length > 1 && (
          <h3 data-owned={owner !== null || undefined}>
            {owner !== null && <PlayerAvatar seat={owner} />}
            {name}
            <small>{list.length}</small>
          </h3>
        )}
        <ul className="ctl-choices">{list.map(row)}</ul>
      </section>
    );
  });
}

/** A forced sale: what is chosen fills the gauge of the debt. */
function Sale({
  state,
  seat,
  named,
  countdown,
  blocked,
  question,
  act,
  tiles,
  onTiles,
}: Shared & {
  tiles: readonly number[];
  onTiles: (tiles: readonly number[]) => void;
}) {
  const { t } = useLocale();
  const actions = legalActions(state, seat);
  const targets = actions.flatMap((action) =>
    action.type === "Sell" ? [action.tile] : [],
  );
  const decline = actions.find((action) => action.type === "Decline");
  const settled = settledSale(state);
  const together = sellsTogether(state);
  // A property sold meanwhile is no longer part of the choice.
  const chosen = tiles.filter((tile) => targets.includes(tile));
  const sale = saleAction(chosen);
  const cash = state.players.find((player) => player.seat === seat)?.cash ?? 0;
  const refund = saleRefund(state, chosen);
  const after = cash + refund;
  const covered =
    cash >= 0 ? 100 : Math.min(100, Math.round((refund / -cash) * 100));
  const sell = (look: "main" | "small") =>
    look === "main" ? (
      <Confirm
        label={sale && confirmLabel(sale, state)}
        empty={t("Choisissez une ville", "Choose a city")}
        blocked={blocked}
        onClick={() => sale && act(sale)}
      />
    ) : (
      sale && (
        <Refuse
          label={confirmLabel(sale, state)}
          blocked={blocked}
          onClick={() => act(sale)}
        />
      )
    );
  return (
    <Sheet
      kind="sell"
      title={named(
        settled
          ? t("Dette réglée !", "Debt settled!")
          : t("Vendre une ville", "Sell a city"),
      )}
      tone={settled ? "gain" : "loss"}
      countdown={countdown}
      question={question}
      answers={
        decline ? (
          <>
            {sell("small")}
            <Confirm
              label={t("Continuer la partie", "Keep playing")}
              empty=""
              blocked={blocked}
              onClick={() => act(decline)}
            />
          </>
        ) : (
          sell("main")
        )
      }
    >
      <div className="ctl-debt" role="status">
        <Ledger
          lines={[
            settled
              ? { label: t("Argent", "Cash"), amount: money(cash) }
              : {
                  label: t("Dette", "Debt"),
                  amount: money(Math.max(0, -cash)),
                },
            ...(chosen.length
              ? [
                  {
                    label:
                      after < 0
                        ? t("Dette après vente", "Debt after sale")
                        : t("Argent après vente", "Cash after sale"),
                    amount: money(Math.abs(after)),
                    balance: true as const,
                    loss: after < 0,
                  },
                ]
              : []),
          ]}
        />
        {!settled && (
          <span
            className="ctl-gauge"
            style={{ "--covered": `${covered}%` } as CSSProperties}
            aria-hidden="true"
          />
        )}
      </div>
      <p className="ctl-note">
        {settled
          ? t(
              "Plus besoin de vendre. Continuez, ou vendez encore une ville.",
              "No need to sell more. Keep playing, or sell another city.",
            )
          : together
            ? t(
                "Choisissez une ou plusieurs villes à vendre à la banque.",
                "Choose one or more cities to sell to the bank.",
              )
            : t(
                "Choisissez la ville à vendre à la banque.",
                "Choose the city to sell to the bank.",
              )}
      </p>
      <ul className="ctl-choices">
        {targets.map((tile) => {
          const property = getProperty(state, tile);
          return (
            <ChoiceRow
              key={tile}
              several={together}
              style={
                { "--accent": tileColor(tile, state.config) } as CSSProperties
              }
              art={<PlaceArt state={state} tile={tile} />}
              title={tileName(tile, state.config)}
              detail={
                <>
                  {getBoard(state.config)[tile].kind === "city" && (
                    <span>{levelName(property?.level ?? 0)}</span>
                  )}
                  <RentFact amount={propertyRent(state, tile)} />
                </>
              }
              price={
                <b className="price-tag" data-gain="true">
                  +{money(propertyRefund(state, tile))}
                </b>
              }
              chosen={chosen.includes(tile)}
              blocked={blocked}
              onClick={() => onTiles(toggleSale(chosen, tile, together))}
            />
          );
        })}
      </ul>
    </Sheet>
  );
}

/** Whole seconds left to answer; a pause stops them. */
export function useCountdown(state: PublicState): number {
  const [now, setNow] = useState(Date.now);
  const deadline = state.pending?.deadline;
  const pausedAt =
    state.pause?.kind === "paused" ? state.pause.startedAt : null;
  useEffect(() => {
    if (pausedAt !== null || deadline === undefined) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [pausedAt, deadline]);
  return deadline === undefined
    ? 0
    : Math.max(0, Math.ceil((deadline - (pausedAt ?? now)) / 1000));
}
