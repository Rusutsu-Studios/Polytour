import { useFrame, useThree } from "@react-three/fiber";
import gsap from "gsap";
import { useEffect, useMemo } from "react";
import type * as THREE from "three";
import type { GameEvent } from "../../shared/engine/index.js";
import { tileCenter } from "./board-layout.js";
import { BOARD_SHOT, type RestingView, ShotView } from "./board-shot.js";

/** What a close-up shows: a piece that moves on the board, or a space. */
export type ShotSubject = THREE.Object3D | number;

/** A slow frame, or the first one after a rest, moves the view no further. */
const LONGEST_FRAME = 0.1;

/**
 * The close-ups of one board. Only the camera knows about them: React keeps the
 * player's own view, and so do the attributes that other pieces measure it from.
 */
export class BoardShot {
  /** From the player's own view (0) to the close one (1). GSAP moves it. */
  mix = 0;
  private readonly view = new ShotView();
  private rest: RestingView | null = null;
  private event: GameEvent | null = null;
  private subject: ShotSubject | null = null;
  private easing: gsap.core.Tween | null = null;
  /** The close view does not come from another one. */
  private fresh = true;
  private wide = false;
  private held = false;
  private readonly invalidate: () => void;
  private readonly tell: (on: boolean) => void;

  /** `tell` lets the page know while the board is not where it rests. */
  constructor(invalidate: () => void, tell: (on: boolean) => void) {
    this.invalidate = invalidate;
    this.tell = tell;
  }

  get on() {
    return this.subject !== null;
  }
  /** The view to start from and to go back to, each time it changes. */
  restAt(rest: RestingView) {
    this.rest = rest;
    this.draw(0);
  }
  /** Comes closer to what an event shows, straight from the last close-up. */
  show(event: GameEvent, subject: ShotSubject) {
    if (this.held || this.event === event) return;
    if (!this.on) this.fresh = true;
    this.event = event;
    this.subject = subject;
    if (!this.wide) this.ease(1, BOARD_SHOT.come);
  }
  /** The event is over: a last look, then back. */
  end(event: GameEvent) {
    if (this.event !== event) return;
    this.event = null;
    this.ease(0, BOARD_SHOT.back, BOARD_SHOT.hold);
  }
  /** What comes next plays all over the board. */
  leave() {
    this.event = null;
    this.ease(0, BOARD_SHOT.back);
  }
  /** The hand is on the board: it looks around by itself. */
  hold(held: boolean) {
    this.held = held;
    if (!held) return;
    this.event = null;
    this.ease(0, BOARD_SHOT.letGo);
  }
  /** Something on the page needs the whole board in its place. */
  keepWide(wide: boolean) {
    if (wide === this.wide) return;
    this.wide = wide;
    if (wide) this.ease(0, BOARD_SHOT.letGo);
    else if (this.event) this.ease(1, BOARD_SHOT.come);
  }
  /** Back at once, like everything else the Director stops. */
  cut() {
    this.easing?.kill();
    this.easing = null;
    this.event = null;
    if (!this.on) return;
    this.mix = 0;
    this.draw(0);
    this.subject = null;
    this.tell(false);
    this.invalidate();
  }
  /** Before each picture. */
  frame(delta: number) {
    if (!this.on) return;
    this.draw(Math.min(delta, LONGEST_FRAME));
    this.invalidate();
  }

  private ease(mix: 0 | 1, duration: number, delay = 0) {
    if (!this.on) return;
    this.easing?.kill();
    if (mix === this.mix && mix === 0) return this.cut();
    this.tell(true);
    this.easing = gsap.to(this, {
      mix,
      duration,
      delay,
      ease: "power2.inOut",
      onUpdate: this.invalidate,
      onComplete: () => {
        if (mix === 0) this.cut();
      },
    });
    this.invalidate();
  }
  private draw(seconds: number) {
    const { rest, subject } = this;
    if (!rest || subject === null) return;
    let x: number;
    let z: number;
    if (typeof subject === "number") [x, z] = tileCenter(subject);
    else ({ x, z } = subject.position);
    this.view.aim(rest, x, z, this.mix, this.fresh ? undefined : seconds);
    this.fresh = false;
  }
}

/**
 * The close-ups of the mounted board. `wide` keeps the whole board in sight:
 * spaces are to be picked, or a choice of this screen stands over one.
 */
export function useBoardShot(wide: boolean): BoardShot {
  const gl = useThree((three) => three.gl);
  const invalidate = useThree((three) => three.invalidate);
  const shot = useMemo(
    () =>
      new BoardShot(
        () => invalidate(),
        (on) =>
          gl.domElement
            .closest(".canvas-layer")
            ?.toggleAttribute("data-board-shot", on),
      ),
    [gl, invalidate],
  );
  useFrame((_, delta) => shot.frame(delta));
  useEffect(() => shot.keepWide(wide), [shot, wide]);
  useEffect(() => {
    const canvas = gl.domElement;
    const fingers = new Set<number>();
    const press = (event: PointerEvent) => {
      fingers.add(event.pointerId);
      shot.hold(true);
    };
    const release = (event: PointerEvent) => {
      fingers.delete(event.pointerId);
      if (fingers.size === 0) shot.hold(false);
    };
    canvas.addEventListener("pointerdown", press);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    return () => {
      canvas.removeEventListener("pointerdown", press);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      shot.cut();
    };
  }, [gl, shot]);
  return shot;
}
