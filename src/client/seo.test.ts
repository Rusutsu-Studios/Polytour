import { expect, it } from "vitest";
import page from "../../index.html?raw";
import card from "../../public/social-card.png?inline";

it("gives the picture of a shared link a new address with each new picture", async () => {
  const picture = await (await fetch(card)).arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", picture));
  const version = [...digest.slice(0, 4)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  const addresses = page.match(/https:[^"]*social-card[^"]*/g);
  expect(addresses).toEqual(
    Array(3).fill(`https://polytour.fun/social-card.png?v=${version}`),
  );
});
