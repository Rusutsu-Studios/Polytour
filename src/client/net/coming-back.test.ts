import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { watchReturns } from "./coming-back.js";

/** A page whose connection the test drives. */
function page(readyState: number = WebSocket.OPEN) {
  const document = Object.assign(new EventTarget(), { hidden: false });
  const window = new EventTarget();
  vi.stubGlobal("document", document);
  vi.stubGlobal("window", window);
  const socket = { readyState } as { readyState: number };
  const state = { socket: socket as { readyState: number } | null | undefined };
  const ask = vi.fn();
  const reconnect = vi.fn(() => {
    state.socket = { readyState: WebSocket.CONNECTING };
  });
  const returns = watchReturns({
    socket: () => state.socket as WebSocket | null | undefined,
    ask,
    reconnect,
  });
  const look = (hidden: boolean) => {
    document.hidden = hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  };
  return {
    state,
    ask,
    reconnect,
    returns,
    sleep: (milliseconds: number, meanwhile = () => {}) => {
      look(true);
      vi.advanceTimersByTime(milliseconds);
      meanwhile();
      look(false);
      // Browsers say it twice when the page itself was put aside.
      window.dispatchEvent(new Event("pageshow"));
    },
    online: () => window.dispatchEvent(new Event("online")),
  };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Coming back to the page", () => {
  it("opens a closed connection again at once, and only once", () => {
    const { state, ask, reconnect, sleep } = page();
    sleep(60_000, () => {
      state.socket = { readyState: WebSocket.CLOSED };
    });
    expect(reconnect).toHaveBeenCalledOnce();
    expect(ask).not.toHaveBeenCalled();
    // Even after a glance away: the player should not wait for the next try.
    state.socket = null;
    sleep(10);
    expect(reconnect).toHaveBeenCalledTimes(2);
  });

  it("asks a connection that looks open for a proof, and replaces a dead one", () => {
    const { ask, reconnect, returns, sleep, state } = page();
    sleep(3_000);
    expect(ask).toHaveBeenCalledExactlyOnceWith(state.socket);
    vi.advanceTimersByTime(2_999);
    returns.heard();
    vi.advanceTimersByTime(60_000);
    expect(reconnect).not.toHaveBeenCalled();

    sleep(3_000);
    expect(ask).toHaveBeenCalledTimes(2);
    // A second look before the answer does not ask again, nor wait longer.
    vi.advanceTimersByTime(1_000);
    sleep(1_000);
    expect(ask).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(1_000);
    expect(reconnect).toHaveBeenCalledOnce();
  });

  it("leaves a connection alone after a glance at something else", () => {
    const { ask, reconnect, sleep } = page();
    sleep(2_999);
    vi.advanceTimersByTime(60_000);
    expect(ask).not.toHaveBeenCalled();
    expect(reconnect).not.toHaveBeenCalled();
  });

  it("does not trust the old connection on a new network, seen or not", () => {
    const { ask, online, returns, sleep } = page();
    online();
    expect(ask).toHaveBeenCalledOnce();
    returns.heard();
    // The phone changed networks in a pocket, for a moment only.
    sleep(1_000, online);
    expect(ask).toHaveBeenCalledTimes(2);
    returns.heard();
    sleep(1_000);
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it("lets a connection open, unless it was already trying before a sleep", () => {
    const { online, reconnect, sleep } = page(WebSocket.CONNECTING);
    online();
    sleep(1_000);
    expect(reconnect).not.toHaveBeenCalled();
    sleep(60_000);
    expect(reconnect).toHaveBeenCalledOnce();
  });

  it("does nothing for a place that is gone, or once stopped", () => {
    const { ask, reconnect, returns, sleep, state } = page();
    sleep(3_000);
    state.socket = undefined;
    vi.advanceTimersByTime(3_000);
    sleep(60_000);
    expect(ask).toHaveBeenCalledOnce();
    expect(reconnect).not.toHaveBeenCalled();
    state.socket = { readyState: WebSocket.OPEN };
    sleep(3_000);
    returns.stop();
    vi.advanceTimersByTime(3_000);
    sleep(60_000);
    expect(ask).toHaveBeenCalledTimes(2);
    expect(reconnect).not.toHaveBeenCalled();
  });
});
