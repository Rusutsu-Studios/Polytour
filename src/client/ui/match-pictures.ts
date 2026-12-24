/**
 * Every picture a match may show in a hurry, the likeliest first: the cards, the
 * kept ones in a player's hand, the spaces, then the moments and the podium.
 */
export const MATCH_PICTURES: readonly string[] = [
  import.meta.glob<string>("./cards/*.webp", {
    eager: true,
    import: "default",
  }),
  import.meta.glob<string>("./held/*.webp", { eager: true, import: "default" }),
  import.meta.glob<string>("./space/*.webp", {
    eager: true,
    import: "default",
  }),
  import.meta.glob<string>("./notice/*.webp", {
    eager: true,
    import: "default",
  }),
].flatMap((folder) => Object.values(folder));
