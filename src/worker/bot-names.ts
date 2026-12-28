/**
 * Names a server bot can get: short enough for a small lobby card, easy to read
 * in French and in English, and far more of them than places at a table.
 */
export const BOT_NAMES = [
  "Alba",
  "Anouk",
  "Atlas",
  "Basile",
  "Bianca",
  "Cleo",
  "Cosmo",
  "Dalia",
  "Diego",
  "Elio",
  "Enzo",
  "Felix",
  "Flora",
  "Gina",
  "Hugo",
  "Ines",
  "Iris",
  "Jade",
  "Juno",
  "Kenzo",
  "Leon",
  "Lina",
  "Lola",
  "Luna",
  "Marius",
  "Maya",
  "Milo",
  "Nina",
  "Nino",
  "Nova",
  "Olga",
  "Orion",
  "Oscar",
  "Otto",
  "Pablo",
  "Pia",
  "Rita",
  "Romeo",
  "Rosa",
  "Ruby",
  "Sacha",
  "Stella",
  "Tara",
  "Theo",
  "Tina",
  "Ugo",
  "Vera",
  "Yuna",
] as const;

/** A name nobody at the table has, drawn again each time a bot sits down. */
export function randomBotName(taken: readonly string[]): string {
  const used = new Set(taken.map((name) => name.toLowerCase()));
  const free = BOT_NAMES.filter((name) => !used.has(name.toLowerCase()));
  const [draw] = crypto.getRandomValues(new Uint32Array(1));
  return free[draw % free.length];
}
