import { PRODUCTION_ORIGIN } from "./seo.js";

/** How long a browser that came once refuses plain HTTP: 180 days. */
const HTTPS_ONLY_SECONDS = 15_552_000;

/**
 * The public addresses, which all answer over HTTPS. Local development does not,
 * and neither does a dev server opened to friends on the same network.
 */
function isPublicHost(hostname: string): boolean {
  return (
    hostname === new URL(PRODUCTION_ORIGIN).hostname ||
    hostname.endsWith(".workers.dev")
  );
}

/**
 * Over plain HTTP, anyone on the same Wi-Fi could read a player's token and play
 * in their place. Only a socket is let through: it belongs to a page opened
 * before this rule, whose player keeps their match until they reload.
 */
export function httpsRedirect(request: Request): Response | null {
  const url = new URL(request.url);
  if (
    url.protocol !== "http:" ||
    !isPublicHost(url.hostname) ||
    request.headers.get("Upgrade")?.toLowerCase() === "websocket"
  )
    return null;
  url.protocol = "https:";
  return new Response(null, {
    status: 308,
    headers: { Location: url.href, "Cache-Control": "no-store" },
  });
}

/**
 * What a page of the game may load and run. Text that got into a page by mistake
 * can then neither run as a script nor call another site, and no other site can
 * show the game in a frame to steal clicks.
 *
 * The nonce is for the bot check Cloudflare adds to pages of the public site: it
 * reads the nonce here and puts it on its own script. Vite's development page has
 * inline scripts and no nonce, so `null` allows them.
 */
export function contentSecurityPolicy(url: URL, nonce: string | null): string {
  // Older Safari versions do not count a socket to the same host as 'self'.
  const socket = `${url.protocol === "https:" ? "wss:" : "ws:"}//${url.host}`;
  return [
    "default-src 'self'",
    `script-src 'self' ${nonce === null ? "'unsafe-inline'" : `'nonce-${nonce}'`}`,
    ...(nonce === null ? ["worker-src 'self' blob:"] : []),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "media-src 'self' data: blob:",
    `connect-src 'self' data: ${socket}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

function newNonce(): string {
  return btoa(
    String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))),
  );
}

/**
 * Adds the protections to an answer of the Worker, in place. Files served without
 * the Worker get theirs from public/_headers.
 */
export function addSecurityHeaders(
  request: Request,
  response: Response,
): Response {
  // An accepted socket is not a document: nothing here applies to it.
  if (response.webSocket) return response;
  const url = new URL(request.url);
  const { headers } = response;
  headers.set("X-Content-Type-Options", "nosniff");
  // No Permissions-Policy may take the microphone away: an iPhone in silent mode
  // would silence the game again (docs/ANIMATION.md, Sound).
  // An address may hold a room code, which lets anyone in.
  headers.set("Referrer-Policy", "same-origin");
  if (url.origin === PRODUCTION_ORIGIN)
    headers.set("Strict-Transport-Security", `max-age=${HTTPS_ONLY_SECONDS}`);
  if (headers.get("Content-Type")?.includes("text/html")) {
    headers.set(
      "Content-Security-Policy",
      contentSecurityPolicy(
        url,
        import.meta.env.MODE === "development" ? null : newNonce(),
      ),
    );
    headers.set("X-Frame-Options", "DENY");
    headers.set("Cross-Origin-Opener-Policy", "same-origin");
  }
  return response;
}
