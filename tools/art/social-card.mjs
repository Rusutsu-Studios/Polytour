/**
 * Takes the 1200 x 630 link preview (docs/SEO.md) from the real home page, so
 * it always shows the current board and pawns. Needs the game running:
 *
 *   node tools/art/social-card.mjs http://127.0.0.1:5173 [public/social-card.png]
 *
 * index.html then names the new picture with a new `?v=`: messaging services keep
 * a picture for as long as its address stays the same.
 */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";

const CARD = "public/social-card.png";
const [url, out = CARD] = process.argv.slice(2);
if (!url) throw new Error("Usage: social-card.mjs <address of the game> [out]");

const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
const page = await browser.newPage({
  viewport: { width: 1200, height: 630 },
  locale: "fr-CH",
  reducedMotion: "reduce",
});
await page.goto(url);
await page
  .locator('.canvas-layer[data-scene-ready="true"]')
  .waitFor({ timeout: 60_000 });
await page.addStyleTag({
  content: `
    .topbar, .lobby-footer, .welcome-copy, .board-center-picker { visibility: hidden !important; }
    .welcome-world { position: fixed !important; inset: -10px -14px -90px 446px !important; }
    .welcome-board-preview { position: absolute !important; inset: 0 !important; }
    .player-crew {
      visibility: visible; position: fixed !important; z-index: 2;
      --room: 156px !important;
      left: 38px !important; right: auto !important; bottom: 12px !important;
      width: 470px !important;
    }
    .link-card { position: fixed; z-index: 2; left: 52px; top: 56px; color: var(--nuit); }
    .link-card .brand { width: 430px; }
    .link-card h2 { margin: 26px 0 8px; font: 400 38px/1.15 var(--font-display); }
    .link-card p { margin: 0; font: 800 23px/1.4 var(--font-body); }`,
});
await page.evaluate(() => {
  const card = document.createElement("div");
  card.className = "link-card";
  const brand = document.querySelector(".brand")?.cloneNode(true);
  if (brand) card.append(brand);
  card.insertAdjacentHTML(
    "beforeend",
    "<h2>Jeu de plateau<br>multijoueur</h2><p>2 à 8 joueurs, entre amis<br>ou avec des bots</p><p>polytour.fun</p>",
  );
  document.body.append(card);
});
// The board follows its new frame, then draws once more.
await page.waitForTimeout(2500);
const picture = await page.screenshot({ path: out });
await browser.close();

if (out === CARD) {
  const version = createHash("sha256")
    .update(picture)
    .digest("hex")
    .slice(0, 8);
  const html = await readFile("index.html", "utf8");
  await writeFile(
    "index.html",
    html.replace(/social-card\.png\?v=\w+/g, `social-card.png?v=${version}`),
  );
}
