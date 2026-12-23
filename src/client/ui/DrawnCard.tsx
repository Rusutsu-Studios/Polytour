import type { ChanceCard } from "../../shared/engine/index.js";
import CardArt from "./CardArt.js";
import "./DrawnCard.css";

/** One Surprise card in the hand, with the deck behind it. Sized in em. */
export default function DrawnCard({
  card,
  roll,
}: {
  card: ChanceCard;
  roll?: number;
}) {
  return (
    <div className="drawn-card" aria-hidden="true">
      <div className="drawn-card-face">
        <CardArt className="chance-art" card={card} roll={roll} />
        <i className="drawn-card-seal">?</i>
      </div>
    </div>
  );
}
