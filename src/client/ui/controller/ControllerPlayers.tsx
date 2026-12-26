import { useState } from "react";
import { TABLE_ORDER } from "../../../shared/board/index.js";
import type {
  PlayerState,
  PublicState,
  Seat,
} from "../../../shared/engine/index.js";
import type { LobbyState } from "../../../shared/protocol/index.js";
import { useLocale } from "../../i18n.js";
import { isAbsent } from "../BotTakeover.js";
import { money, playerStyle } from "../board-display.js";
import { botDifficultyName } from "../bot-display.js";
import CoinIcon from "../CoinIcon.js";
import Icon from "../Icon.js";
import {
  clockText,
  type MatchClockState,
  useRemainingSeconds,
} from "../match-clock.js";
import PlayerAvatar from "../PlayerAvatar.js";
import type { MoneyMoves } from "../useMoneyMoves.js";
import { CityLine } from "./ControllerCities.js";
import { countryGroups } from "./tile-groups.js";

/** Everybody's money, in the order they play. A tap opens someone's cities. */
export default function ControllerPlayers({
  state,
  lobby,
  mySeats,
  active,
  moves,
  clock,
}: {
  state: PublicState;
  lobby: LobbyState | null;
  mySeats: readonly Seat[];
  /** Whose turn it is, once the wheel has told. */
  active: Seat | null;
  moves: MoneyMoves;
  clock: MatchClockState;
}) {
  const { t } = useLocale();
  const seconds = useRemainingSeconds(clock);
  const [open, setOpen] = useState<Seat | null>(null);
  const players = TABLE_ORDER.flatMap((seat) => {
    const player = state.players.find((each) => each.seat === seat);
    return player ? [player] : [];
  });
  const statusOf = (player: PlayerState) => {
    if (player.bankrupt) return t("En faillite", "Bankrupt");
    if (player.control === "bot")
      return t(
        `Bot ${botDifficultyName(player.botDifficulty ?? state.config.botDifficulty).toLowerCase()}`,
        `${botDifficultyName(player.botDifficulty ?? state.config.botDifficulty)} bot`,
      );
    if (isAbsent(lobby, player.seat)) return t("Absent", "Away");
    if (player.onIsland) return t("Sur l’île", "On the Island");
    if (mySeats.includes(player.seat))
      return mySeats.length > 1
        ? t("Sur ce téléphone", "On this phone")
        : t("Vous", "You");
    return null;
  };
  return (
    <section className="ctl-card" aria-labelledby="ctl-players-title">
      <header className="ctl-card-head">
        <h2 id="ctl-players-title">{t("Joueurs", "Players")}</h2>
        {seconds !== null && (
          <span>
            {t(
              `Fin dans ${clockText(seconds)}`,
              `Ends in ${clockText(seconds)}`,
            )}
          </span>
        )}
      </header>
      <ul className="ctl-players">
        {players.map((player) => {
          const count = player.properties.length;
          const cash = moves.cash.get(player.seat) ?? player.cash;
          const shown = open === player.seat && count > 0;
          const status = statusOf(player);
          return (
            <li
              key={player.seat}
              style={playerStyle(player.seat)}
              data-active={active === player.seat || undefined}
              data-bankrupt={player.bankrupt || undefined}
            >
              <button
                type="button"
                className="ctl-player"
                aria-expanded={shown}
                aria-disabled={count === 0 || undefined}
                data-brief="true"
                onClick={() =>
                  setOpen(shown || count === 0 ? null : player.seat)
                }
              >
                <PlayerAvatar
                  seat={player.seat}
                  mood={
                    player.bankrupt
                      ? "out"
                      : isAbsent(lobby, player.seat)
                        ? "away"
                        : "calm"
                  }
                />
                <span className="ctl-player-text">
                  <strong>{player.name}</strong>
                  <small>
                    {status && <span>{status}</span>}
                    <span>
                      <Icon name="build" size={15} />
                      {t(
                        `${count} ville${count > 1 ? "s" : ""}`,
                        `${count} ${count === 1 ? "city" : "cities"}`,
                      )}
                    </span>
                    {player.heldCards.length > 0 && (
                      <span>
                        <Icon name="journal" size={15} />
                        {t(
                          `${player.heldCards.length} carte${player.heldCards.length > 1 ? "s" : ""}`,
                          `${player.heldCards.length} card${player.heldCards.length > 1 ? "s" : ""}`,
                        )}
                      </span>
                    )}
                  </small>
                </span>
                {!player.bankrupt && (
                  <b
                    className="ctl-player-cash"
                    data-debt={cash < 0 || undefined}
                  >
                    <CoinIcon />
                    {money(cash)}
                  </b>
                )}
                {count > 0 && (
                  <span className="ctl-chevron" aria-hidden="true">
                    <Icon name="arrow" size={18} />
                  </span>
                )}
              </button>
              {shown && (
                <ul className="ctl-lines">
                  {countryGroups(state, player.seat).flatMap(({ tiles }) =>
                    tiles.map((tile) => (
                      <CityLine key={tile} state={state} tile={tile} />
                    )),
                  )}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
