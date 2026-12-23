import "./Trophy.css";

/** The cup of the match winner. */
export default function Trophy() {
  return (
    <svg
      className="trophy"
      viewBox="0 0 100 110"
      aria-hidden="true"
      focusable="false"
    >
      <path
        className="trophy-handles"
        d="M24 20H9c-2 20 6 32 22 34M76 20h15c2 20-6 32-22 34"
      />
      <path
        className="trophy-gold"
        d="M22 8h56c3 40-7 58-28 63C29 66 19 48 22 8zM44 68h12v16H44z"
      />
      <path className="trophy-foot" d="M26 84h48v18H26z" />
      <path
        className="trophy-star"
        d="m50 21 4.6 9.4 10.4 1.5-7.5 7.3 1.8 10.3L50 44.6l-9.3 4.9 1.8-10.3L35 31.9l10.4-1.5z"
      />
    </svg>
  );
}
