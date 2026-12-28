/** The characters of a room code, in rows short enough for four arrows. */
export const CODE_ROWS = ["ABCDEFGH", "JKLMNPQR", "STUVWXYZ", "23456789"];
export const CODE_LENGTH = 6;
const CHARACTERS = CODE_ROWS.join("");

/** What pressing a key of the pad, or of a keyboard, makes of a code. */
export function typeInCode(code: string, key: string): string {
  if (key === "Backspace" || key === "Delete") return code.slice(0, -1);
  const character = key.toUpperCase();
  return character.length === 1 && CHARACTERS.includes(character)
    ? (code + character).slice(0, CODE_LENGTH)
    : code;
}

/** The code inside something pasted: a code, or the address of a room. */
export function codeFrom(text: string): string {
  const room = /[?&]room=([a-z0-9]{6})/i.exec(text)?.[1] ?? text;
  return [...room].reduce(typeInCode, "");
}
