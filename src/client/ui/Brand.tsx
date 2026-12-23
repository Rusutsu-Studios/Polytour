import "./Brand.css";

/** A place on the map whose heart is the board, seen from above. */
export default function Brand() {
  return (
    <span className="brand">
      <svg
        className="brand-mark"
        viewBox="0 0 28 32"
        aria-hidden="true"
        focusable="false"
      >
        <path d="M14 31C5.6 22.7 1 17 1 11.9A12.6 11.7 0 0 1 14 .5a12.6 11.7 0 0 1 13 11.4C27 17 22.4 22.7 14 31Z" />
        <path className="brand-board" d="m14 5.5 7 6.5-7 6.5L7 12l7-6.5Z" />
      </svg>
      Polytour
    </span>
  );
}
