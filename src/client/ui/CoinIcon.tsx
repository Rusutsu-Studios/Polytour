/** The gold coin of the board's cash piles, beside an amount. */
export default function CoinIcon() {
  return (
    <svg
      className="coin-symbol"
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <ellipse cx="12" cy="13.5" rx="11" ry="10.5" fill="#b9801f" />
      <circle cx="12" cy="11.5" r="11" fill="#f4b93b" />
      <circle cx="12" cy="11.5" r="8.3" fill="#ffdb75" />
      <path d="M4.8 7.4A8.3 8.3 0 0 1 17 4.8" className="coin-shine" />
      <path
        d="M12.0 5.3L13.7 9.3L18.1 9.7L14.8 12.6L15.8 16.9L12.0 14.6L8.2 16.9L9.2 12.6L5.9 9.7L10.3 9.3z"
        fill="#c98a1e"
      />
    </svg>
  );
}
