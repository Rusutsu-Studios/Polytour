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
  // The question mark belongs to the Surprise cards.
  const seal = card !== "Taxes" && card !== "Sale";
  return (
    <div className="drawn-card" aria-hidden="true">
      <div className="drawn-card-face print">
        <CardArt className="chance-art" card={card} roll={roll} />
        {seal && <i className="drawn-card-seal">?</i>}
      </div>
    </div>
  );
}
