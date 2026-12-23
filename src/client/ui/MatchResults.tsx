import type { CSSProperties } from "react";
import type {
  PlayerState,
  PublicState,
  Seat,
  WinKind,
} from "../../shared/engine/index.js";
import { translate as t } from "../i18n.js";
import ActionButton from "./ActionButton.js";
import { money, PLAYER_COLORS } from "./board-display.js";
import Icon from "./Icon.js";
import { Box, Cup, Drum, OnGround, Slab, Town, Tree, tint } from "./iso-kit.js";
import { PawnFigure } from "./PawnPortrait.js";
import { PlayerAvatar, ReturnToLobby } from "./RoomPeople.js";
import "./MatchResults.css";

function victoryReason(kind: WinKind) {
  const reasons: Record<WinKind, string> = {
    "last-standing": t(
      "Tous les autres joueurs ont fait faillite.",
      "All other players went bankrupt.",
    ),
    "triple-monopoly": t("Trois monopoles.", "Three complete countries."),
    "line-monopoly": t(
      "Une ligne entière du plateau réunie.",
      "Every property on one side of the board.",
    ),
    "resort-monopoly": t(
      "Toutes les destinations de vacances réunies.",
      "All four beaches.",
    ),
    "round-limit": t(
      "La plus grande fortune à la fin des manches.",
      "Highest net worth at the round limit.",
    ),
    "time-limit": t(
      "La plus grande fortune à la fin du temps imparti.",
      "Highest net worth when time runs out.",
    ),
  };
  return reasons[kind];
}

const STEPS = [
  { x: 0, width: 46, height: 46, foot: 0.6 },
  { x: -104, width: 42, height: 27, foot: 0.52 },
  { x: 104, width: 42, height: 17, foot: 0.52 },
] as const;
/** Players past the third step stand on the ground, left and right in turn. */
const aside = (index: number) =>
  (index % 2 ? 1 : -1) * (176 + Math.floor((index - 3) / 2) * 44);

/** Paper scraps, spread by a fixed rule so that every screen agrees. */
const SCRAPS = Array.from({ length: 34 }, (_, index) => ({
  x: ((index * 97) % 460) - 230,
  y: ((index * 53) % 128) - 108,
  turn: (index * 47) % 180,
  delay: ((index * 29) % 34) * 11,
}));

/** The winner on the highest step, the others in the order of the standings. */
function Podium({
  places,
  winner,
  rank,
  broke,
}: {
  places: readonly Seat[];
  winner: Seat;
  rank: (index: number) => number;
  broke: (seat: Seat) => boolean;
}) {
  const colors = [...places.map((seat) => PLAYER_COLORS[seat]), "#f3c04f"];
  return (
    <svg
      className="podium"
      viewBox="-230 -114 460 166"
      style={{ "--region": PLAYER_COLORS[winner] } as CSSProperties}
      aria-hidden="true"
      focusable="false"
    >
      <rect x="-600" y="-400" width="1200" height="800" fill={tint(5)} />
      <Town seed={winner + 3} />
      <Box
        x={-4.6}
        y={-4.6}
        w={9.2}
        d={9.2}
        h={3}
        faces={[tint(22), tint(36), tint(48)]}
      />
      <g transform="translate(0 -3)">
        <Slab x={-4.4} y={-4.4} w={8.8} d={8.8} fill="#fff" />
        <OnGround>
          <circle r="3.1" fill={tint(9)} />
        </OnGround>
      </g>
      <Tree x={-0.9} y={-4.9} s={1.1} />
      <Tree x={3.9} y={-3.9} s={1.1} />
      <Tree x={-3.9} y={3.9} s={1.1} />
      <g className="podium-scraps">
        {SCRAPS.map(({ x, y, turn, delay }, index) => (
          <g key={x + y} transform={`translate(${x} ${y}) rotate(${turn})`}>
            <path
              d="M-3.4-1.8h6.8v3.6h-6.8Z"
              fill={colors[index % colors.length]}
              style={{ animationDelay: `${delay}ms` }}
            />
          </g>
        ))}
      </g>
      {places
        .map((seat, index) => ({ seat, index, step: STEPS[index] }))
        // The steps at the back first, the winner in front of everybody.
        .reverse()
        .map(({ seat, index, step }) => {
          const x = step?.x ?? aside(index);
          const y = step ? 26 : 34;
          return (
            <g key={seat}>
              {step && (
                <>
                  <ellipse
                    cx={x + 12}
                    cy={y + 3}
                    rx={step.width + 6}
                    ry={step.width / 2 + 3}
                    fill="rgb(21 25 30 / 9%)"
                  />
                  <Drum
                    cx={x}
                    cy={y}
                    r={step.width}
                    h={step.height}
                    top="#fff"
                    side={index ? "#e3eaee" : "#f3c04f"}
                  />
                  <text
                    x={x}
                    y={y + step.width / 2 - step.height / 2 + 6}
                    textAnchor="middle"
                    fontSize={index ? 17 : 23}
                    fontWeight="800"
                    fill={index ? "#56616b" : "#6b4a06"}
                  >
                    {rank(index)}
                  </text>
                </>
              )}
              <PawnFigure
                seat={seat}
                x={x}
                y={y - (step?.height ?? 0) + 4}
                scale={step?.foot ?? 0.46}
                arms={index ? "rest" : "cheer"}
                mood={index && broke(seat) ? "sorry" : "glad"}
              />
              {index === 0 && (
                <g transform={`translate(${x + 26} ${y - 88}) scale(.5)`}>
                  <Cup />
                </g>
              )}
            </g>
          );
        })}
    </svg>
  );
}

export default function MatchResults({
  players,
  result,
  leader,
  leaderName,
  disabled,
  pending,
  onLobby,
  onLeave,
  onJournal,
  leaving,
}: {
  players: readonly PlayerState[];
  result: NonNullable<PublicState["result"]>;
  /** Only the room leader brings everyone back for another game. */
  leader: boolean;
  leaderName: string | undefined;
  disabled: boolean;
  /** A room command awaits its answer. */
  pending: boolean;
  onLobby: () => void;
  onLeave: () => void;
  onJournal: (button: HTMLButtonElement) => void;
  leaving: boolean;
}) {
  const player = (seat: Seat) => players.find((entry) => entry.seat === seat);
  const { standings, winner } = result;
  const winnerWealth =
    standings.find((standing) => standing.seat === winner)?.netWorth ?? 0;
  const richest = Math.max(1, ...standings.map(({ netWorth }) => netWorth));
  // Only a tie below the winner is a tie: the rules have chosen the winner.
  const rank = (index: number) =>
    standings[index].seat === winner
      ? 1
      : standings.findIndex(
          ({ seat, netWorth }) =>
            seat !== winner && netWorth === standings[index].netWorth,
        ) + 1;
  return (
    <>
      <div className="results-picture">
        <Podium
          places={standings.map(({ seat }) => seat)}
          winner={winner}
          rank={rank}
          broke={(seat) => Boolean(player(seat)?.bankrupt)}
        />
      </div>
      <header className="results-winner">
        <div>
          <p className="victory-call">{t("Victoire !", "Victory!")}</p>
          <h2 id="winner-heading">
            {player(winner)?.name}{" "}
            <span>{t("remporte la partie", "wins the game")}</span>
          </h2>
          <p className="victory-reason">{victoryReason(result.kind)}</p>
        </div>
        <div className="winner-wealth">
          <span>{t("Fortune finale", "Final net worth")}</span>
          <strong>{money(winnerWealth)}</strong>
        </div>
      </header>
      <div className="standings-label">
        <span>{t("Classement final", "Final standings")}</span>
        <span>{t("Argent", "Cash")}</span>
        <span>{t("Propriétés", "Properties")}</span>
        <span>{t("Total", "Total")}</span>
      </div>
      <ol className="standings">
        {standings.map(({ seat, netWorth }, index) => {
          const cash = Math.min(player(seat)?.cash ?? 0, netWorth);
          return (
            <li
              key={seat}
              data-winner={seat === winner}
              style={{ "--player-color": PLAYER_COLORS[seat] } as CSSProperties}
            >
              <span className="standing-rank">{rank(index)}</span>
              <PlayerAvatar seat={seat} />
              <span className="standing-name">
                <b>{player(seat)?.name}</b>
                {netWorth > 0 && (
                  <i style={{ width: `${(netWorth / richest) * 100}%` }} />
                )}
              </span>
              <span>
                <span className="sr-only">{t("Argent", "Cash")} </span>
                {money(cash)}
              </span>
              <span>
                <span className="sr-only">
                  {t("Propriétés", "Properties")}{" "}
                </span>
                {money(netWorth - cash)}
              </span>
              <strong>
                <span className="sr-only">{t("Total", "Total")} </span>
                {money(netWorth)}
              </strong>
            </li>
          );
        })}
      </ol>
      <footer className="results-actions">
        {!leader && (
          <p className="results-leader-note">
            {t(
              `${leaderName ?? "Le chef de salle"} peut ramener tout le monde au salon pour une autre partie.`,
              `${leaderName ?? "The room leader"} can bring everyone back to the lobby for another game.`,
            )}
          </p>
        )}
        <button
          type="button"
          className="text-button"
          onClick={(event) => onJournal(event.currentTarget)}
        >
          <Icon name="journal" size={18} />
          {t("Voir le journal de la partie", "View game log")}
        </button>
        <ActionButton
          type="button"
          className="button secondary"
          onClick={onLeave}
          disabled={leaving}
          disabledReason={t(
            "Vous quittez la salle. Veuillez patienter.",
            "You are leaving the room. Please wait.",
          )}
        >
          {t("Quitter la salle", "Leave the room")}
        </ActionButton>
        {leader && (
          <ReturnToLobby
            finished
            disabled={disabled || leaving}
            pending={pending}
            onConfirm={onLobby}
          />
        )}
      </footer>
    </>
  );
}
