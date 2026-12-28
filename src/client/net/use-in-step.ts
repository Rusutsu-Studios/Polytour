import { type RefObject, useEffect, useRef, useState } from "react";
import type { ClientMessage, LobbyState } from "../../shared/protocol/index.js";
import { director } from "../director/director.js";
import { isTold } from "../director/moments.js";
import type { Display } from "../display.js";
import { inStep } from "./in-step.js";

type Role = Extract<ClientMessage, { type: "step" }>["as"];

/** A television that nobody can see shows nothing to wait for. */
function usePageShown(): boolean {
  const [shown, setShown] = useState(!document.hidden);
  useEffect(() => {
    const look = () => setShown(!document.hidden);
    look();
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, []);
  return shown;
}

/**
 * Tells the room whether this page is a television or a phone in front of one,
 * and passes on what each of them has to say while both are there. A page with
 * a board says nothing at all.
 */
export function useInStep({
  socket,
  online,
  display,
  lobby,
}: {
  socket: RefObject<WebSocket | null>;
  /** Connected to a room that knows these messages. */
  online: boolean;
  /** Null while this page shows nothing of the match. */
  display: Display | null;
  lobby: LobbyState | null;
}) {
  const told = useRef<{ socket: WebSocket; role: Role } | null>(null);
  const looked = usePageShown();
  const television = display === "tv" && looked;
  const beside = lobby?.tv === true;
  const [role, setRole] = useState<Role>(null);
  useEffect(() => {
    const ws = socket.current;
    if (!online || ws?.readyState !== WebSocket.OPEN) return setRole(null);
    const before = told.current?.socket === ws ? told.current.role : null;
    // A phone that waited for a television once goes on: one that comes and
    // goes would cost a message each time.
    const next: Role = television
      ? "tv"
      : display === "controller" && (beside || before === "controller")
        ? "controller"
        : null;
    setRole(next);
    if (next === before) return;
    told.current = { socket: ws, role: next };
    ws.send(JSON.stringify({ type: "step", as: next } satisfies ClientMessage));
  }, [socket, online, television, display, beside]);
  const together = online && role !== null && lobby?.inStep === true;
  useEffect(() => {
    if (!together) return;
    const say = (news: ClientMessage) => {
      if (socket.current?.readyState === WebSocket.OPEN)
        socket.current.send(JSON.stringify(news));
    };
    inStep.connect(say, role === "controller");
    // One that comes back stands on the last state: the phones that were
    // waiting for what it missed need not.
    const { shown } = inStep.getSnapshot();
    if (role === "tv" && shown) say({ type: "shown", seq: shown });
    return () => inStep.connect(null);
  }, [socket, together, role]);
  // Hidden too, where nobody hears it: it knows where it stands on its return.
  useEffect(() => {
    if (display !== "tv") return;
    return director.onReveal((event, seq) => {
      if (!event || isTold(event)) inStep.tell({ type: "shown", seq });
    });
  }, [display]);
}
