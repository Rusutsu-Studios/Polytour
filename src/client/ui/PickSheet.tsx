import { motion } from "motion/react";
import type { Action } from "../../shared/engine/index.js";
import {
  actionCost,
  championshipCost,
  getProperty,
  nextChampionship,
  type PublicState,
  propertyRent,
  type Seat,
  travelSalary,
} from "../../shared/engine/index.js";
import { useDirector } from "../director/director.js";
import { translate as t, useLocale } from "../i18n.js";
import ActionButton from "./ActionButton.js";
import { money, PLAYER_COLORS, tileName } from "./board-display.js";
import type { BoardPickAction } from "./board-pick.js";
import CardArt from "./CardArt.js";
import {
  actionKey,
  actionLabel,
  pickConfirmLabel,
  pickDetail,
} from "./decision-copy.js";
import Icon from "./Icon.js";
import {
  DecisionTimer,
  type Figure,
  Figures,
  PlacePicture,
  typeset,
} from "./PlaceSheet.js";
import type { SheetSide } from "./sheet-dock.js";

type Pending = Extract<
  NonNullable<PublicState["pending"]>,
  { kind: "travel" | "host" | "card-target" }
>;

/**
 * World tour, championship and card targets are answered by clicking a lot.
 * The sheet keeps to a corner, says what the click means and confirms it.
 */
export default function PickSheet({
  state,
  pending,
  seat,
  title,
  hint,
  choices,
  picked,
  freeRoll,
  decline,
  countdown,
  side,
  blocked,
  unavailableReason,
  onPick,
  act,
}: {
  state: PublicState;
  pending: Pending;
  seat: Seat;
  title: string;
  hint: string;
  choices: readonly BoardPickAction[];
  picked: BoardPickAction | undefined;
  freeRoll: Action | undefined;
  decline: Action | undefined;
  countdown: number;
  side: SheetSide;
  blocked: boolean;
  unavailableReason: string;
  onPick: (tile: number) => void;
  act: (action: Action) => void;
}) {
  // Subscribing re-renders the sheet when the language changes.
  useLocale();
  const { reducedMotion } = useDirector();
  const cash = state.players.find((player) => player.seat === seat)?.cash ?? 0;
  const owner = picked ? getProperty(state, picked.tile)?.owner : undefined;
  // A card keeps its rule in sight; elsewhere the figures take its place.
  const card = pending.kind === "card-target" ? pending.card : null;
  const label =
    pending.kind === "travel"
      ? t("Destination", "Destination")
      : pending.kind === "host"
        ? t("Ville hôte", "Host city")
        : t("Ville ciblée", "Target city");
  const buttons = (
    <>
      {picked && (
        <ActionButton
          type="button"
          className="button primary decision-confirm"
          disabled={blocked}
          onClick={() => act(picked)}
        >
          {blocked ? (
            <>
              <span className="spinner" aria-hidden="true" />
              {t("Veuillez patienter…", "Please wait…")}
            </>
          ) : (
            pickConfirmLabel(picked, state)
          )}
        </ActionButton>
      )}
      {freeRoll && (
        <ActionButton
          type="button"
          className={`button ${choices.length > 0 ? "secondary" : "primary"}`}
          disabled={blocked}
          disabledReason={unavailableReason}
          onClick={() => act(freeRoll)}
        >
          <Icon name="dice" size={20} />
          {t("Lancer les dés", "Roll the dice")}
        </ActionButton>
      )}
      {decline && (
        <ActionButton
          type="button"
          className="button quiet"
          disabled={blocked}
          disabledReason={unavailableReason}
          onClick={() => act(decline)}
        >
          {actionLabel(decline, state)}
        </ActionButton>
      )}
    </>
  );
  return (
    <motion.section
      className="corner-sheet surface decision-panel decision-pick"
      data-kind={pending.kind}
      data-side={side}
      data-own="true"
      data-busy={blocked}
      data-picked={Boolean(picked)}
      aria-labelledby="decision-heading"
      aria-describedby="decision-description"
      aria-busy={blocked}
      initial={reducedMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reducedMotion ? 0 : 0.24, ease: "easeOut" }}
    >
      <header className="corner-header">
        {card && <CardArt card={card} className="corner-card" />}
        <h2 id="decision-heading">{title}</h2>
        <DecisionTimer seconds={countdown} />
      </header>
      <div className="corner-body">
        {choices.length > 0 && (
          <div className="corner-place">
            <span className="corner-picture" data-empty={!picked}>
              {picked ? (
                <PlacePicture
                  close
                  state={state}
                  tile={picked.tile}
                  color={owner == null ? undefined : PLAYER_COLORS[owner]}
                />
              ) : (
                <Icon name="pin" size={22} />
              )}
            </span>
            <span className="corner-choice">
              <span className="corner-select">
                <select
                  className="pick-list"
                  aria-label={label}
                  value={picked?.tile ?? ""}
                  disabled={blocked}
                  data-disabled-reason={unavailableReason}
                  onChange={(event) => {
                    if (event.target.value !== "")
                      onPick(Number(event.target.value));
                  }}
                >
                  <option value="" disabled>
                    {t(
                      `Choisir dans la liste (${choices.length})`,
                      `Choose from the list (${choices.length})`,
                    )}
                  </option>
                  {choices.map((action) => (
                    <option key={actionKey(action)} value={action.tile}>
                      {tileName(action.tile, state.config)}
                      {action.type === "ChooseHost"
                        ? ` · ×${nextChampionship(state, action.tile).multiplier}${championshipCost(state, action.tile) > 0 ? ` · ${money(championshipCost(state, action.tile))}` : ""}`
                        : ""}
                    </option>
                  ))}
                </select>
                <Icon name="updown" size={16} />
              </span>
              <span className="corner-detail">
                {picked
                  ? pickDetail(picked, state)
                  : t("ou cliquez une case", "or click a space")}
              </span>
            </span>
          </div>
        )}
        <p
          id="decision-description"
          className={picked && !card ? "sr-only" : "corner-hint"}
        >
          {typeset(hint)}
        </p>
        {picked && !card && (
          <Figures
            className="decision-ledger"
            items={pickFigures(state, picked, seat, cash)}
          />
        )}
      </div>
      <footer className="corner-footer">{buttons}</footer>
    </motion.section>
  );
}

function pickFigures(
  state: PublicState,
  action: BoardPickAction,
  seat: Seat,
  cash: number,
): Figure[] {
  const cost = actionCost(state, action);
  if (action.type === "ChooseHost")
    return [
      {
        label: t("À payer", "Amount due"),
        value: money(championshipCost(state, action.tile)),
      },
      {
        label: t("Nouveau loyer", "New rent"),
        value: money(
          propertyRent(
            {
              ...state,
              championshipHost: nextChampionship(state, action.tile),
            },
            action.tile,
          ),
        ),
      },
      {
        label: t("Argent restant", "Cash remaining"),
        value: money(cash - championshipCost(state, action.tile)),
        balance: true,
      },
    ];
  // A flight past Start collects the salary on the way.
  const salary = travelSalary(state, seat, action.tile);
  return [
    { label: t("À payer", "Amount due"), value: money(cost) },
    {
      label: t("Il vous restera", "You keep"),
      value: money(cash + salary - cost),
      note:
        salary > 0
          ? t(`+${money(salary)} au départ`, `+${money(salary)} at Start`)
          : undefined,
      balance: true,
    },
  ];
}
