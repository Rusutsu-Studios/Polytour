import CardArt, { type Card } from "./CardArt.js";
import "./DrawnCard.css";

/** One card in the hand, with the deck behind it. Sized in em. */
export default function DrawnCard({
  card,
  roll,
}: {
  card: Card;
  roll?: number;
}) {
  return (
    <div className="drawn-card" aria-hidden="true">
      <div className="drawn-card-face print">
        <CardArt className="chance-art" card={card} roll={roll} />
        {card !== "Taxes" && <i className="drawn-card-seal">?</i>}
      </div>
    </div>
  );
}
