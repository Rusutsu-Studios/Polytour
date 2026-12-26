import gsap from "gsap";
import {
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { BOARD_ZOOM, clampBoardZoom } from "../board-view.js";
import {
  BOARD_DRAG_THRESHOLD,
  type BoardOrientation,
  type BoardPan,
  CENTERED_BOARD,
  clampBoardPan,
  DEFAULT_BOARD_ORIENTATION,
  nearestDiagonalYaw,
  rotateBoardOrientation,
  TOUCH_DRAG_THRESHOLD,
} from "./board-framing.js";
import { whenQuiet } from "./when-quiet.js";

/** Above this, one finger moves a close view instead of turning the board. */
const CLOSE_VIEW = 1.05;
/** How long the wheel stands still before the zoom it chose is saved. */
const ZOOM_CHOSEN_MS = 250;

/**
 * User gestures change only framing; game animation remains with the Director.
 * Orbit is free while the board is held; at rest it shows a diagonal.
 *
 * On a phone the board is small: two fingers bring what lies between them
 * closer, one finger then moves the view, and a close view goes where the game
 * happens.
 */
export function useBoardView({
  layer,
  enabled,
  locked,
  zoom,
  requestedZoom,
  onViewZoom,
  reducedMotion,
  onZoom,
  resetKey,
  limits,
  unitsPerPixel,
  orientation,
  onOrientation,
  canStartGesture,
  phone,
  lean,
  middle,
  follow,
}: {
  layer: RefObject<HTMLElement | null>;
  enabled: boolean;
  locked: boolean;
  zoom: number;
  requestedZoom: number;
  onViewZoom: (zoom: number) => void;
  reducedMotion: boolean;
  onZoom?: (zoom: number) => void;
  resetKey?: number;
  limits: BoardPan;
  unitsPerPixel: number;
  orientation: BoardOrientation;
  onOrientation: (orientation: BoardOrientation) => void;
  canStartGesture: (x: number, y: number) => boolean;
  /** The board has the room a phone leaves it. */
  phone: boolean;
  /** The pitch of the resting view, on top of the camera's own. */
  lean: number;
  /** The middle of the board's room, in the pixels of the layer. */
  middle: BoardPan;
  /** Where the game happens, and the pan that shows it in the middle. */
  follow: { tile: number; pan: BoardPan } | null;
}) {
  const [pan, setPan] = useState(CENTERED_BOARD);
  const latest = useRef({
    enabled,
    locked,
    zoom,
    onViewZoom,
    reducedMotion,
    onZoom,
    limits,
    unitsPerPixel,
    orientation,
    onOrientation,
    canStartGesture,
    phone,
    lean,
    middle,
    follow,
  });
  latest.current = {
    enabled,
    locked,
    zoom,
    onViewZoom,
    reducedMotion,
    onZoom,
    limits,
    unitsPerPixel,
    orientation,
    onOrientation,
    canStartGesture,
    phone,
    lean,
    middle,
    follow,
  };
  const effectivePan = useMemo(() => clampBoardPan(pan, limits), [pan, limits]);
  const currentPan = useRef(effectivePan);
  currentPan.current = effectivePan;
  const resetTween = useRef<gsap.core.Tween | null>(null);
  // Separate from the reset: zooming interrupts a reset but not a settle.
  const settleTween = useRef<gsap.core.Tween | null>(null);
  const followTween = useRef<gsap.core.Tween | null>(null);
  const stopFollow = useCallback(() => {
    followTween.current?.kill();
    followTween.current = null;
  }, []);
  const held = useRef(false);
  const previousResetKey = useRef(resetKey);
  const previousZoom = useRef(requestedZoom);
  // A turn of the wheel is dozens of zooms. Each one shows at once, but to save it
  // draws the whole match again: only the last one is.
  const [chosenZoom] = useState(() =>
    whenQuiet(ZOOM_CHOSEN_MS, (chosen: number) => {
      previousZoom.current = chosen;
      latest.current.onZoom?.(chosen);
    }),
  );
  const stopReset = useCallback(() => {
    resetTween.current?.kill();
    resetTween.current = null;
  }, []);
  const stopSettle = useCallback(() => {
    settleTween.current?.kill();
    settleTween.current = null;
  }, []);
  const settleYaw = useCallback(() => {
    if (resetTween.current || settleTween.current) return;
    const { yaw } = latest.current.orientation;
    const target = nearestDiagonalYaw(yaw);
    if (yaw === target) return;
    // A grab can arrive before React renders this tick, so keep latest current.
    const turn = (value: number) => {
      const next = { ...latest.current.orientation, yaw: value };
      latest.current.orientation = next;
      latest.current.onOrientation(next);
    };
    if (latest.current.reducedMotion || Math.abs(target - yaw) < 0.001) {
      turn(target);
      return;
    }
    const view = { yaw };
    settleTween.current = gsap.to(view, {
      yaw: target,
      duration: 0.35,
      ease: "power2.out",
      onUpdate: () => turn(view.yaw),
      onComplete: () => {
        settleTween.current = null;
        // GSAP rounds its values; rest on the exact diagonal.
        turn(target);
      },
    });
  }, []);
  /** Eases a phone's view to another zoom, on the space where the game is. */
  const showCloser = useCallback(
    (zoom: number, seconds: number) => {
      stopFollow();
      const { pan: target } = latest.current.follow ?? { pan: CENTERED_BOARD };
      const show = (view: BoardPan & { zoom: number }) => {
        latest.current.zoom = view.zoom;
        latest.current.onViewZoom(view.zoom);
        setPan({ x: view.x, y: view.y });
      };
      if (latest.current.reducedMotion) {
        show({ ...target, zoom });
        return;
      }
      const view = { ...currentPan.current, zoom: latest.current.zoom };
      followTween.current = gsap.to(view, {
        ...target,
        zoom,
        duration: seconds,
        ease: "power2.inOut",
        onUpdate: () => show(view),
        onComplete: () => {
          followTween.current = null;
        },
      });
    },
    [stopFollow],
  );
  const resetView = useCallback(() => {
    stopReset();
    stopSettle();
    stopFollow();
    chosenZoom.set(BOARD_ZOOM.default);
    chosenZoom.flush();
    if (latest.current.reducedMotion) {
      setPan(CENTERED_BOARD);
      latest.current.onOrientation(DEFAULT_BOARD_ORIENTATION);
      latest.current.onViewZoom(BOARD_ZOOM.default);
      return;
    }
    const view = {
      ...currentPan.current,
      ...latest.current.orientation,
      zoom: latest.current.zoom,
    };
    resetTween.current = gsap.to(view, {
      x: 0,
      y: 0,
      yaw: 0,
      pitch: 0,
      zoom: BOARD_ZOOM.default,
      duration: 0.55,
      ease: "power2.inOut",
      onUpdate: () => {
        setPan({ x: view.x, y: view.y });
        latest.current.onOrientation({ yaw: view.yaw, pitch: view.pitch });
        latest.current.onViewZoom(view.zoom);
      },
      onComplete: () => {
        resetTween.current = null;
      },
    });
  }, [stopReset, stopSettle, stopFollow, chosenZoom]);

  // Menu reset works even while direct gestures are locked.
  useLayoutEffect(() => {
    if (previousResetKey.current !== resetKey) {
      previousResetKey.current = resetKey;
      resetView();
    } else if (previousZoom.current !== requestedZoom) {
      previousZoom.current = requestedZoom;
      chosenZoom.drop();
      stopReset();
      // The slider can interrupt a reset halfway through its turn.
      settleYaw();
      if (phone) showCloser(requestedZoom, 0.4);
      else onViewZoom(requestedZoom);
    }
  }, [
    resetKey,
    requestedZoom,
    onViewZoom,
    resetView,
    stopReset,
    settleYaw,
    phone,
    showCloser,
    chosenZoom,
  ]);
  // Only a view brought closer hides part of the board, and loses the pawn.
  const followed = follow?.tile ?? null;
  useEffect(() => {
    if (!phone || followed === null || held.current) return;
    if (latest.current.zoom > CLOSE_VIEW) showCloser(latest.current.zoom, 0.7);
  }, [phone, followed, showCloser]);
  useEffect(
    () => () => {
      stopReset();
      stopSettle();
      stopFollow();
    },
    [stopReset, stopSettle, stopFollow],
  );
  useEffect(() => {
    window.addEventListener("pagehide", chosenZoom.flush);
    return () => {
      window.removeEventListener("pagehide", chosenZoom.flush);
      chosenZoom.flush();
    };
  }, [chosenZoom]);
  useEffect(() => {
    if (!reducedMotion) return;
    if (resetTween.current) resetView();
    else if (settleTween.current) {
      stopSettle();
      settleYaw();
    }
  }, [reducedMotion, resetView, stopSettle, settleYaw]);
  // A board held off its diagonal has narrower limits. Keep the chosen pan until
  // it rests again, so a turn that springs back returns to the same view.
  const resting = orientation.yaw === nearestDiagonalYaw(orientation.yaw);
  useEffect(() => {
    if (!resting) return;
    setPan((value) => {
      const next = clampBoardPan(value, limits);
      return next.x === value.x && next.y === value.y ? value : next;
    });
  }, [limits, resting]);

  useEffect(() => {
    const element = layer.current;
    if (!element) return;
    const pointers = new Map<number, BoardPan>();
    let start = CENTERED_BOARD;
    let last = CENTERED_BOARD;
    let dragged = false;
    let panGesture = false;
    let hovered = false;
    let controlHeld = false;
    let pinch: { distance: number; zoom: number; middle: BoardPan } | null =
      null;
    const active = (allowLocked = false) =>
      latest.current.enabled &&
      (allowLocked || !latest.current.locked) &&
      !Array.from(
        document.querySelectorAll(
          "dialog[open], [role='dialog'], [role='alertdialog']",
        ),
      ).some((dialog) => dialog.getClientRects().length > 0);
    const onBoard = (event: PointerEvent | WheelEvent) =>
      event.target instanceof HTMLCanvasElement &&
      latest.current.canStartGesture(event.clientX, event.clientY);
    const changeZoom = (value: number) => {
      stopReset();
      const next = clampBoardZoom(value);
      latest.current.onViewZoom(next);
      latest.current.zoom = next;
      chosenZoom.set(next);
      // A reset stopped halfway still ends on a diagonal; a held board waits.
      if (pointers.size === 0) settleYaw();
    };
    const distance = () => {
      const [a, b] = [...pointers.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    /** Halfway between the two fingers, in the pixels of the layer. */
    const halfway = () => {
      const [a, b] = [...pointers.values()];
      const box = element.getBoundingClientRect();
      return { x: (a.x + b.x) / 2 - box.left, y: (a.y + b.y) / 2 - box.top };
    };
    /** Zooms a phone's view on what is under the fingers, and moves with them. */
    const pinchView = (from: NonNullable<typeof pinch>) => {
      stopReset();
      const { zoom: before, unitsPerPixel: units, middle } = latest.current;
      const zoom = Math.min(
        BOARD_ZOOM.max,
        Math.max(BOARD_ZOOM.min, (from.zoom * distance()) / from.distance),
      );
      const next = (units * before) / zoom;
      const now = halfway();
      const then = from.middle;
      from.middle = now;
      latest.current.zoom = zoom;
      latest.current.unitsPerPixel = next;
      latest.current.onViewZoom(zoom);
      setPan((value) => ({
        x: value.x + (now.x - middle.x) * next - (then.x - middle.x) * units,
        y: value.y - (now.y - middle.y) * next + (then.y - middle.y) * units,
      }));
    };
    const capture = (pointerId: number) => {
      if (element.hasPointerCapture(pointerId)) return;
      try {
        element.setPointerCapture(pointerId);
      } catch {
        // A cancelled pointer may already have left the document.
      }
    };
    const down = (event: PointerEvent) => {
      if (pointers.size === 0) dragged = false;
      if (
        !active() ||
        event.button !== 0 ||
        event.ctrlKey ||
        event.metaKey ||
        !onBoard(event)
      )
        return;
      // A plain tile click preserves the tool focus restored after inspection.
      if (resetTween.current) changeZoom(latest.current.zoom);
      // After changeZoom, which can start a settle: the hand takes over.
      stopSettle();
      stopFollow();
      held.current = true;
      event.preventDefault();
      const point = { x: event.clientX, y: event.clientY };
      pointers.set(event.pointerId, point);
      if (pointers.size === 1) {
        start = point;
        last = point;
        dragged = false;
        panGesture =
          event.shiftKey ||
          (latest.current.phone && latest.current.zoom > CLOSE_VIEW);
        element.dataset.boardDragging = "false";
      } else if (pointers.size === 2) {
        dragged = true;
        element.dataset.boardDragging = "true";
        pinch = {
          distance: Math.max(1, distance()),
          zoom: latest.current.zoom,
          middle: halfway(),
        };
        for (const pointerId of pointers.keys()) capture(pointerId);
      }
    };
    const move = (event: PointerEvent) => {
      if (!pointers.has(event.pointerId)) {
        hovered = onBoard(event);
        return;
      }
      if (!active()) {
        pointers.clear();
        held.current = false;
        pinch = null;
        element.dataset.boardDragging = "false";
        settleYaw();
        return;
      }
      const point = { x: event.clientX, y: event.clientY };
      pointers.set(event.pointerId, point);
      if (pointers.size >= 2 && pinch) {
        if (latest.current.phone) pinchView(pinch);
        else changeZoom((pinch.zoom * distance()) / pinch.distance);
        event.preventDefault();
        return;
      }
      if (
        !dragged &&
        Math.hypot(point.x - start.x, point.y - start.y) >=
          (event.pointerType === "touch"
            ? TOUCH_DRAG_THRESHOLD
            : BOARD_DRAG_THRESHOLD)
      ) {
        element.focus({ preventScroll: true });
        dragged = true;
        element.dataset.boardDragging = "true";
        capture(event.pointerId);
      }
      if (dragged) {
        const dx = point.x - last.x;
        const dy = point.y - last.y;
        if (panGesture) {
          const { unitsPerPixel: units, limits: bounds } = latest.current;
          setPan((value) => {
            // Move from what is on screen: the kept pan may lie past the edge.
            const shown = clampBoardPan(value, bounds);
            return clampBoardPan(
              { x: shown.x + dx * units, y: shown.y - dy * units },
              bounds,
            );
          });
        } else {
          const next = rotateBoardOrientation(
            latest.current.orientation,
            dx,
            dy,
            latest.current.lean,
          );
          latest.current.orientation = next;
          latest.current.onOrientation(next);
        }
        event.preventDefault();
      }
      last = point;
    };
    const up = (event: PointerEvent) => {
      // Transferring implicit canvas capture must not end an active touch.
      if (event.type === "lostpointercapture" && event.target !== element)
        return;
      pointers.delete(event.pointerId);
      if (element.hasPointerCapture(event.pointerId))
        element.releasePointerCapture(event.pointerId);
      if (pointers.size < 2 && pinch) {
        pinch = null;
        if (latest.current.phone) {
          // The other finger goes on with the view it now has. The preference
          // keeps steps of a tenth, the view stays as the fingers left it.
          panGesture = latest.current.zoom > CLOSE_VIEW;
          chosenZoom.set(clampBoardZoom(latest.current.zoom));
          chosenZoom.flush();
        }
      }
      if (pointers.size === 0) {
        held.current = false;
        element.dataset.boardDragging = "false";
        // Also after a plain click or a pan: either may have stopped a settle.
        settleYaw();
      }
      const remaining = pointers.values().next().value;
      if (remaining) start = last = remaining;
    };
    const click = (event: MouseEvent) => {
      if (!dragged || event.detail === 0) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const wheel = (event: WheelEvent) => {
      if (
        !active(true) ||
        (event.ctrlKey && controlHeld) ||
        event.metaKey ||
        event.deltaY === 0 ||
        !(event.target instanceof HTMLCanvasElement)
      )
        return;
      event.preventDefault();
      if (latest.current.locked) return;
      changeZoom(
        latest.current.zoom - Math.sign(event.deltaY) * BOARD_ZOOM.step,
      );
    };
    const keydown = (event: KeyboardEvent) => {
      controlHeld = event.ctrlKey;
      const target = event.target;
      if (
        !active() ||
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        (target instanceof Element &&
          target.closest(
            "input, textarea, select, [contenteditable]:not([contenteditable='false'])",
          ))
      )
        return;
      const focus = document.activeElement;
      if (focus !== element && !(hovered && focus === document.body)) return;
      if (event.key === "+" || event.key === "=")
        changeZoom(latest.current.zoom + BOARD_ZOOM.step);
      else if (event.key === "-")
        changeZoom(latest.current.zoom - BOARD_ZOOM.step);
      else if (event.key === "0") {
        resetView();
      } else return;
      event.preventDefault();
    };
    // Trackpad pinch reports Ctrl+wheel without a physical Control key press.
    const keyup = (event: KeyboardEvent) => {
      controlHeld = event.ctrlKey;
    };
    const blur = () => {
      controlHeld = false;
    };
    const leave = () => {
      hovered = false;
    };
    element.addEventListener("pointerdown", down, true);
    element.addEventListener("pointermove", move, true);
    element.addEventListener("pointerup", up, true);
    element.addEventListener("pointercancel", up, true);
    element.addEventListener("lostpointercapture", up, true);
    element.addEventListener("click", click, true);
    element.addEventListener("wheel", wheel, { passive: false });
    element.addEventListener("pointerleave", leave);
    window.addEventListener("keydown", keydown);
    window.addEventListener("keyup", keyup);
    window.addEventListener("blur", blur);
    return () => {
      element.dataset.boardDragging = "false";
      element.removeEventListener("pointerdown", down, true);
      element.removeEventListener("pointermove", move, true);
      element.removeEventListener("pointerup", up, true);
      element.removeEventListener("pointercancel", up, true);
      element.removeEventListener("lostpointercapture", up, true);
      element.removeEventListener("click", click, true);
      element.removeEventListener("wheel", wheel);
      element.removeEventListener("pointerleave", leave);
      window.removeEventListener("keydown", keydown);
      window.removeEventListener("keyup", keyup);
      window.removeEventListener("blur", blur);
    };
  }, [
    layer,
    resetView,
    stopReset,
    stopSettle,
    stopFollow,
    settleYaw,
    chosenZoom,
  ]);
  return effectivePan;
}
