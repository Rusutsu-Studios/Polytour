/**
 * A live amount or clock: every digit sits in a cell of one width. Named as a
 * whole, or a screen reader would spell it one cell at a time.
 */
export default function Digits({ text }: { text: string }) {
  return (
    <span role="img" aria-label={text}>
      {[...text].map((char, index) =>
        char >= "0" && char <= "9" ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: a cell is its position.
          <span key={index} className="digit">
            {char}
          </span>
        ) : (
          char
        ),
      )}
    </span>
  );
}
