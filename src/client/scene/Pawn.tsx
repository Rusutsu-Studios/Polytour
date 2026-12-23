import { useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import type { PawnId } from "../../shared/board/index.js";
import type { Seat } from "../../shared/engine/index.js";
import { useLocale } from "../i18n.js";
import { PLAYER_COLORS } from "../ui/board-display.js";
import { LOT_TOP, pawnScale, pawnSpot, type Vec3 } from "./board-layout.js";
import { pawnSignTexture } from "./board-textures.js";
import {
  fadeFigure,
  pawnBaseGeometry,
  pawnFigureGeometry,
  pawnGeometry,
} from "./models.js";
import { rimGeometry } from "./rim.js";
import { SHADES } from "./toon.js";

// The pawn base sits this far below the pawn group's origin, before scaling.
const PAWN_BASE = 0.03;
/** Height of a pawn's head above its base, before scaling. */
const PAWN_HEAD = 0.86;
/** The pawn whose turn it is grows a little at a crowded table. */
const PLAYING_SCALE = 1.1;
/** An arrow keeps this height over a small pawn, off the price behind it. */
const ARROW_HEIGHT = 0.7;
const ARROW_SIZE = 0.6;
/** Width of "You" on the ground, during your turn and while others play. */
const NAME_SIZE = 0.64;
const WAITING_NAME_SIZE = 0.54;
/** Over the head, your word clears the arrow of whoever plays beside you. */
const NAME_LIFT = 0.28;
/** Room under the feet of a pawn, in heights of the word. */
const NAME_GAP = 0.3;
/** Radius of the gold disc under the pawn in turn, before scaling. */
const DISC = 0.28;
/** Width of the pale rim around a waiting pawn, before scaling. */
const RIM = 0.014;
/** Strength of its rim and of its feet: every price reads through the rest. */
const RIM_STRENGTH = 0.6;
const SEE_THROUGH = 0.6;
/** Without its rim, a waiting pawn needs a little more substance. */
const RIMLESS_SEE_THROUGH = 0.7;
/**
 * Drawing order of the pawns. First the shape of every waiting figure, without
 * colour; then all that is solid, cut out where a waiting figure stands before
 * it; then the see-through colours. So only the board shows through a pawn, and
 * the colours of two players never mix. What is solid is marked transparent, at
 * full opacity, only to be drawn after those shapes.
 */
const WAITING_NAME_ORDER = 1.9;
const SHAPE_ORDER = 2;
const SOLID_ORDER = 2.5;
const SEE_THROUGH_ORDER = 3;
const SIGN_ORDER = 5;

/** World position of a seat's pawn standing on a space. */
export function pawnPosition(seat: Seat, tile: number, crowded: boolean): Vec3 {
  const [x, z] = pawnSpot(seat, tile, crowded);
  return [x, LOT_TOP + PAWN_BASE * pawnScale(crowded), z];
}

/**
 * Where the word "You" stands: at the feet, or over the head where `namedAbove`
 * says so, higher still next to the arrow of the player in turn.
 */
export type NamePlace = "feet" | "head" | "high";

/**
 * An arrow over the pawn in turn. This screen's own pawn has the word "You"
 * instead, on the ground before its feet: over its head it would hide the name
 * and the price behind it. While others play, the figures that stand in front of
 * the word are drawn over it.
 */
function PawnSign({
  text,
  seat,
  playing,
  place,
  y,
}: {
  text: string | null;
  seat: Seat;
  playing: boolean;
  place: NamePlace;
  /** Where the point of a sign over the head stands. */
  y: number;
}) {
  const below = text !== null && place === "feet";
  const lift = text !== null && place === "high" ? NAME_LIFT : 0;
  const texture = useMemo(
    () => pawnSignTexture(text, seat, playing, below),
    [text, seat, playing, below],
  );
  useEffect(() => () => texture.dispose(), [texture]);
  const size = text ? (playing ? NAME_SIZE : WAITING_NAME_SIZE) : ARROW_SIZE;
  return (
    <sprite
      name={`pawn-sign-${seat}`}
      position={[0, below ? 0 : y + lift + size * 0.3, 0]}
      center={[0.5, below ? 1 + NAME_GAP : 0.5]}
      scale={[size, size * 0.625, 1]}
      renderOrder={below && !playing ? WAITING_NAME_ORDER : SIGN_ORDER}
    >
      <spriteMaterial
        map={texture}
        transparent
        depthTest={false}
        toneMapped={false}
      />
    </sprite>
  );
}

/**
 * Every shape of one pawn, for its turn and for the wait. Built once per pawn: its
 * rim takes several milliseconds, too long for the moment the turn passes.
 */
function usePawnShapes(pawn: PawnId, color: string, rimmed: boolean) {
  const shapes = useMemo(() => {
    const figure = fadeFigure(pawnFigureGeometry(pawn, color));
    return {
      whole: pawnGeometry(pawn, color),
      base: pawnBaseGeometry(color),
      figure,
      /** Around the figure alone, while it waits. */
      rim: rimmed ? rimGeometry(figure, RIM) : null,
    };
  }, [pawn, color, rimmed]);
  useEffect(
    () => () => {
      for (const shape of Object.values(shapes)) shape?.dispose();
    },
    [shapes],
  );
  return shapes;
}
type PawnShapes = ReturnType<typeof usePawnShapes>;

/** The figurine of a player in turn: one mesh in its own colours. */
function SolidFigurine({ shapes }: { shapes: PawnShapes }) {
  return (
    <mesh geometry={shapes.whole} castShadow renderOrder={SOLID_ORDER}>
      <meshToonMaterial gradientMap={SHADES} vertexColors transparent />
    </mesh>
  );
}

/**
 * The figurine of a waiting player. The board shows through the figure, most of
 * all where a price may stand behind it, while its base, its feet and its rim
 * keep it easy to find and to tell apart.
 *
 * A figure is made of overlapping parts, so its nearest surface is found first,
 * in a pass that draws no colour: without it, the head would show inside the
 * hat. That pass is transparent too: drawn with the opaque meshes, it would
 * hide the space behind the figure. It comes before every colour of the pawns,
 * so of two overlapping figures only the nearer one shows. It also signs its
 * pixels in the stencil: the rim keeps out of its own figure and draws one edge
 * around it, never around each of its parts.
 */
function WaitingFigurine({ seat, shapes }: { seat: Seat; shapes: PawnShapes }) {
  return (
    <>
      <mesh geometry={shapes.base} castShadow renderOrder={SOLID_ORDER}>
        <meshToonMaterial gradientMap={SHADES} vertexColors transparent />
      </mesh>
      <mesh geometry={shapes.figure} renderOrder={SHAPE_ORDER}>
        <meshBasicMaterial
          transparent
          colorWrite={false}
          polygonOffset
          polygonOffsetFactor={1}
          polygonOffsetUnits={1}
          stencilWrite
          stencilRef={seat + 1}
          stencilZPass={THREE.ReplaceStencilOp}
        />
      </mesh>
      {shapes.rim && (
        <mesh geometry={shapes.rim} renderOrder={SEE_THROUGH_ORDER}>
          <meshBasicMaterial
            color="#fffaf0"
            side={THREE.BackSide}
            transparent
            opacity={RIM_STRENGTH}
            depthWrite={false}
            toneMapped={false}
            stencilWrite
            stencilRef={seat + 1}
            stencilFunc={THREE.NotEqualStencilFunc}
          />
        </mesh>
      )}
      <mesh geometry={shapes.figure} renderOrder={SEE_THROUGH_ORDER}>
        <meshToonMaterial
          gradientMap={SHADES}
          vertexColors
          transparent
          opacity={shapes.rim ? SEE_THROUGH : RIMLESS_SEE_THROUGH}
          depthWrite={false}
        />
      </mesh>
    </>
  );
}

export function Pawn({
  seat,
  pawn,
  active,
  own,
  signed,
  namePlace,
  solid,
  crowded,
  potato,
  groupRef,
}: {
  seat: Seat;
  pawn: PawnId;
  active: boolean;
  own: boolean;
  /** False while a decision already marks its space, or tags the board. */
  signed: boolean;
  namePlace: NamePlace;
  /** False while others play: the board shows through the figure. */
  solid: boolean;
  crowded: boolean;
  /** The lightest graphics draw waiting pawns without their rim. */
  potato: boolean;
  groupRef: (group: THREE.Group | null) => void;
}) {
  const { t } = useLocale();
  const { invalidate } = useThree();
  const color = PLAYER_COLORS[seat];
  const shapes = usePawnShapes(pawn, color, !potato);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another look needs a new frame.
  useEffect(() => {
    invalidate();
  }, [pawn, solid, potato, invalidate]);
  const scale = pawnScale(crowded) * (active && crowded ? PLAYING_SCALE : 1);
  return (
    <group
      ref={groupRef}
      name={`pawn-${seat}`}
      userData={{ seeThrough: !solid }}
      position={[...pawnPosition(seat, 0, crowded)]}
    >
      {active && (
        <mesh
          position={[0, 0.012, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={scale}
          renderOrder={SOLID_ORDER}
        >
          <circleGeometry args={[DISC, 28]} />
          <meshBasicMaterial color="#ffcf59" transparent toneMapped={false} />
        </mesh>
      )}
      {signed && (active || own) && (
        <PawnSign
          text={own ? t("Vous", "You") : null}
          seat={seat}
          playing={active}
          place={namePlace}
          y={Math.max(PAWN_HEAD * scale, ARROW_HEIGHT)}
        />
      )}
      {/* The figurine faces the camera. */}
      <group rotation={[0, Math.PI / 4, 0]} scale={scale}>
        {solid ? (
          <SolidFigurine shapes={shapes} />
        ) : (
          <WaitingFigurine seat={seat} shapes={shapes} />
        )}
      </group>
    </group>
  );
}
