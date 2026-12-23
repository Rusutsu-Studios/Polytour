import "./PriceLabel.css";

/**
 * "Acheter · 60 k" on a button: the amount hangs on its own tag, and the words
 * read aloud stay whole.
 */
export default function PriceLabel({ text }: { text: string }) {
  const cut = text.lastIndexOf(" · ");
  if (cut < 0) return <span className="price-verb">{text}</span>;
  const price = text.slice(cut + 3);
  return (
    <>
      <span className="price-verb">{text.slice(0, cut)}</span>
      <span className="sr-only"> · </span>
      <b className="price-tag" data-free={!/\d/.test(price) || undefined}>
        {price}
      </b>
    </>
  );
}
