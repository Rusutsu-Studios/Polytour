/** A page away for longer than this may come back to a dead connection. */
const LONG_ABSENCE_MS = 3_000;
/** How long the room gets to prove, on that return, that it still answers. */
const PROOF_OF_LIFE_MS = 3_000;

/**
 * A phone that slept, or changed networks, comes back to a connection that is
 * closed, or that looks open and is dead. The player should not notice: the
 * first is opened again at once, the second has to answer.
 */
export function watchReturns({
  socket,
  ask,
  reconnect,
}: {
  /** The connection in use; undefined while none is wanted. */
  socket: () => WebSocket | null | undefined;
  /** Sends something the room always answers. */
  ask: (ws: WebSocket) => void;
  /** Starts over at once, whatever the last connection still pretends. */
  reconnect: () => void;
}) {
  let proof: ReturnType<typeof setTimeout> | undefined;
  let hiddenAt: number | null = document.hidden ? Date.now() : null;
  /** The network came back while nobody looked. */
  let newNetwork = false;
  /** Whatever the room says, this connection is alive. */
  function heard() {
    if (proof) clearTimeout(proof);
    proof = undefined;
  }
  function comeBack(event: Event) {
    if (event.type === "online") newNetwork = true;
    if (document.hidden) {
      hiddenAt ??= Date.now();
      return;
    }
    const away = hiddenAt === null ? 0 : Date.now() - hiddenAt;
    const long = away >= LONG_ABSENCE_MS;
    const moved = newNetwork;
    hiddenAt = null;
    newNetwork = false;
    const ws = socket();
    if (ws === undefined) return;
    // One that was still opening before a sleep may never finish.
    if (ws?.readyState === WebSocket.CONNECTING && !long) return;
    if (ws?.readyState !== WebSocket.OPEN) {
      heard();
      reconnect();
      return;
    }
    // A new network leaves the old connection open, and dead, at once.
    if ((!moved && !long) || proof) return;
    ask(ws);
    proof = setTimeout(() => {
      proof = undefined;
      if (socket() === ws) reconnect();
    }, PROOF_OF_LIFE_MS);
  }
  document.addEventListener("visibilitychange", comeBack);
  window.addEventListener("pageshow", comeBack);
  window.addEventListener("online", comeBack);
  return {
    heard,
    stop() {
      heard();
      document.removeEventListener("visibilitychange", comeBack);
      window.removeEventListener("pageshow", comeBack);
      window.removeEventListener("online", comeBack);
    },
  };
}
