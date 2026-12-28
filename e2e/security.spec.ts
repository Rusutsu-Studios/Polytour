import { expect, type Page, test } from "@playwright/test";
import { addBots } from "./lobby.js";

type Watched = Window & { refused: string[]; injected?: boolean };

/** Everything the page's security policy refused, as "directive: address". */
async function watchPolicy(page: Page) {
  await page.addInitScript(() => {
    const surface = window as unknown as Watched;
    surface.refused = [];
    document.addEventListener("securitypolicyviolation", (event) => {
      surface.refused.push(`${event.effectiveDirective}: ${event.blockedURI}`);
    });
  });
  return () => page.evaluate(() => (window as unknown as Watched).refused);
}

test("plays a match under the security policy, with a hostile name as text", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.text().startsWith("THREE.")) errors.push(message.text());
  });
  const refused = await watchPolicy(page);
  const response = await page.goto("/");
  expect(response?.headers()["content-security-policy"]).toMatch(
    /script-src 'self' 'nonce-[^']+';/,
  );

  const name = "<img src=x onerror=a()>";
  await page.locator("#player-name").fill(name);
  await page.getByRole("button", { name: "Jouer", exact: true }).click();
  await expect(page.locator(".lobby-seat").first()).toContainText(name);
  await addBots(page, 1);
  await page.getByRole("button", { name: "Démarrer la partie" }).click();
  await expect(
    page.locator('.board-stage .canvas-layer[data-scene-ready="true"]'),
  ).toBeVisible({ timeout: 60_000 });
  await expect(page.locator(".player-name").first()).toContainText(name);
  // Long enough for the scene, the sounds and the first turn to be loaded.
  await page.waitForTimeout(6_000);

  await expect(page.locator('img[src="x"]')).toHaveCount(0);
  expect(await refused()).toEqual([]);
  expect(errors).toEqual([]);
});

test("runs no script that got into the page and calls no other site", async ({
  page,
}) => {
  const refused = await watchPolicy(page);
  await page.goto("/");
  const outcome = await page.evaluate(async () => {
    const script = document.createElement("script");
    script.textContent = "window.injected = true";
    document.body.append(script);
    const image = document.createElement("div");
    image.innerHTML = '<img src="data:," onerror="window.injected = true">';
    document.body.append(image);
    const called = await fetch("https://elsewhere.example/").then(
      () => true,
      () => false,
    );
    await new Promise((resolve) => setTimeout(resolve, 200));
    return {
      called,
      injected: (window as unknown as Watched).injected ?? false,
    };
  });
  expect(outcome).toEqual({ called: false, injected: false });
  const directives = (await refused()).map((entry) => entry.split(":")[0]);
  expect(directives).toEqual(
    expect.arrayContaining([
      "script-src-elem",
      "script-src-attr",
      "connect-src",
    ]),
  );
});

test("does not open inside another site", async ({ page, baseURL }) => {
  await page.route("http://elsewhere.example/", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<iframe src="${baseURL}/"></iframe>`,
    }),
  );
  await page.goto("http://elsewhere.example/");
  await expect
    .poll(() => page.frames()[1]?.url())
    .toBe("chrome-error://chromewebdata/");
});

test("protects the files served without the Worker", async ({ request }) => {
  const page = await (await request.get("/")).text();
  const script = page.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
  for (const path of [script ?? "", "/favicon.svg", "/connection-probe.txt"]) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
    expect(response.headers()["x-content-type-options"], path).toBe("nosniff");
  }
});

test("lets browsers keep the files named after their content, and no other", async ({
  request,
}) => {
  const page = await (await request.get("/")).text();
  const script = page.match(/src="(\/assets\/[^"]+\.js)"/)?.[1] ?? "";
  const cache = async (path: string, headers = {}) => {
    const response = await request.get(path, { headers });
    return [response.status(), response.headers()["cache-control"] ?? ""];
  };
  const year = "public, max-age=31536000, immutable";
  expect(await cache(script)).toEqual([200, year]);

  // The pawns and the sounds keep their name when they change. Cloudflare sets no
  // Cache-Control of its own when a browser asks for a part of a file.
  const again = "public, max-age=0, must-revalidate";
  expect(await cache("/assets/pawns/car-0.webp")).toEqual([200, again]);
  expect(await cache("/assets/audio/dice.webm")).toEqual([200, again]);
  const part = await cache("/assets/audio/dice.webm", { range: "bytes=0-9" });
  expect(part[1]).toBe(again);

  // A file that a new version removed, and the pages themselves.
  const missing = "/assets/index-gone0000.js";
  for (const [status, value] of [
    await cache(missing),
    await cache(missing, { accept: "text/html" }),
  ]) {
    expect(status).toBe(404);
    expect(value).not.toContain("immutable");
  }
  for (const path of ["/", "/?room=ABC234"])
    expect((await cache(path))[1], path).not.toContain("immutable");
});
