import { useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import type { PawnId } from "../../shared/board/index.js";
import type { Seat } from "../../shared/engine/index.js";
import { useLocale } from "../i18n.js";
import { PLAYER_COLORS } from "../ui/board-display.js";
import { LOT_TOP, pawnScale, pawnSpot, type Vec3 } from "./board-layout.js";
import { pawnSignTexture } from "./board-textures.js";
import { lineGeometry } from "./ink.js";
import { LineMaterial } from "./Line.js";
import {
  pawnBaseGeometry,
  pawnFigureGeometry,
  pawnGeometry,
} from "./models.js";
import { SHADES } from "./toon.js";

// The pawn base sits this far below the pawn group's origin, before scaling.
const PAWN_BASE = 0.03;
/** Height of a pawn's head above its base, before scaling. */
const PAWN_HEAD = 0.86;
/** The pawn whose turn it is grows a little at a crowded table. */
const PLAYING_SCALE = 1.1;
/** A sign keeps this height over a small pawn, off the price behind it. */
const SIGN_HEIGHT = 0.7;
const SIGN_LIFT = 0.46;
/** Radius of the gold disc under the pawn in turn, before scaling. */
const DISC = 0.28;
/** Width of the line around a pawn, before scaling: ink or, waiting, ivory. */
const RIM = 0.014;
const SEE_THROUGH = 0.5;
/** Without its rim, a waiting pawn needs a little more substance. */
const RIMLESS_SEE_THROUGH = 0.6;
/**
 * Drawing order of the pawns. First the shape of every waiting figure, without
 * colour; then all that is solid, cut out where a waiting figure stands before
 * it, with the ink around it; then the see-through colours. So only the board
 * shows through a pawn, and the colours of two players never mix. What is solid
 * is marked transparent, at full opacity, only to be drawn after those shapes.
 */
const SHAPE_ORDER = 2;
const SOLID_ORDER = 2.5;
const INK_ORDER = 2.6;
const SEE_THROUGH_ORDER = 3;

/** World position of a seat's pawn standing on a space. */
export function pawnPosition(seat: Seat, tile: number, crowded: boolean): Vec3 {
  const [x, z] = pawnSpot(seat, tile, crowded);
  return [x, LOT_TOP + PAWN_BASE * pawnScale(crowded), z];
}

/** Over a pawn: an arrow for the player in turn, "You" for this screen's own. */
function PawnSign({
  text,
  color,
  playing,
  y,
}: {
  text: string | null;
  color: string;
  playing: boolean;
  y: number;
}) {
  const texture = useMemo(
    () => pawnSignTexture(text, color, playing),
    [text, color, playing],
  );
  useEffect(() => () => texture.dispose(), [texture]);
  // "You" stays small while its player waits: it stands over a neighbour's name.
  const size = text ? (playing ? 0.8 : 0.54) : 0.6;
  return (
    <sprite
      position={[0, y + size * 0.3, 0]}
      scale={[size, size * 0.625, 1]}
      renderOrder={5}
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
 * The figurine of a player in turn: one mesh in its own colours, inside one ink
 * line. The mesh signs its pixels in the stencil and the line keeps out of them,
 * so no line ever crosses a face or runs around the base.
 */
function SolidFigurine({
  seat,
  pawn,
  color,
  line,
}: {
  seat: Seat;
  pawn: PawnId;
  color: string;
  line: boolean;
}) {
  const parts = useMemo(() => {
    const figure = pawnFigureGeometry(pawn, color);
    const shape = line ? lineGeometry([figure], RIM) : null;
    figure.dispose();
    return { whole: pawnGeometry(pawn, color), line: shape };
  }, [pawn, color, line]);
  useEffect(
    () => () => {
      parts.whole.dispose();
      parts.line?.dispose();
    },
    [parts],
  );
  return (
    <>
      <mesh geometry={parts.whole} castShadow renderOrder={SOLID_ORDER}>
        <meshToonMaterial
          gradientMap={SHADES}
          vertexColors
          transparent
          stencilWrite
          stencilRef={seat + 1}
          stencilZPass={THREE.ReplaceStencilOp}
        />
      </mesh>
      {parts.line && (
        <mesh geometry={parts.line} renderOrder={INK_ORDER}>
          <LineMaterial
            transparent
            stencilWrite
            stencilRef={seat + 1}
            stencilFunc={THREE.NotEqualStencilFunc}
          />
        </mesh>
      )}
    </>
  );
}

/**
 * The figurine of a waiting player. The board shows through the figure, while
 * its base and its rim keep it easy to find and to tell apart.
 *
 * A figure is made of overlapping parts, so its nearest surface is found first,
 * in a pass that draws no colour: without it, the head would show inside the
 * hat. That pass is transparent too: drawn with the opaque meshes, it would
 * hide the space behind the figure. It comes before every colour of the pawns,
 * so of two overlapping figures only the nearer one shows. It also signs its
 * pixels in the stencil: the rim keeps out of its own figure and draws one line
 * around it, never around each of its parts.
 */
function WaitingFigurine({
  seat,
  pawn,
  color,
  rim,
}: {
  seat: Seat;
  pawn: PawnId;
  color: string;
  rim: boolean;
}) {
  const parts = useMemo(() => {
    const figure = pawnFigureGeometry(pawn, color);
    return {
      base: pawnBaseGeometry(color),
      figure,
      hull: rim ? lineGeometry([figure], RIM) : null,
    };
  }, [pawn, color, rim]);
  useEffect(
    () => () => {
      parts.base.dispose();
      parts.figure.dispose();
      parts.hull?.dispose();
    },
    [parts],
  );
  return (
    <>
      <mesh geometry={parts.base} castShadow renderOrder={SOLID_ORDER}>
        <meshToonMaterial gradientMap={SHADES} vertexColors transparent />
      </mesh>
      <mesh geometry={parts.figure} renderOrder={SHAPE_ORDER}>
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
      {parts.hull && (
        <mesh geometry={parts.hull} renderOrder={SEE_THROUGH_ORDER}>
          <meshBasicMaterial
            color="#fffaf0"
            side={THREE.BackSide}
            transparent
            opacity={0.95}
            depthWrite={false}
            toneMapped={false}
            stencilWrite
            stencilRef={seat + 1}
            stencilFunc={THREE.NotEqualStencilFunc}
          />
        </mesh>
      )}
      <mesh geometry={parts.figure} renderOrder={SEE_THROUGH_ORDER}>
        <meshToonMaterial
          gradientMap={SHADES}
          vertexColors
          transparent
          opacity={rim ? SEE_THROUGH : RIMLESS_SEE_THROUGH}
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
  solid,
  lifted,
  crowded,
  potato,
  groupRef,
}: {
  seat: Seat;
  pawn: PawnId;
  active: boolean;
  own: boolean;
  /** False while others play: the board shows through the figure. */
  solid: boolean;
  /** Its sign moves up, over the arrow of the player in turn on its space. */
  lifted: boolean;
  crowded: boolean;
  /** The lightest graphics draw pawns without the line around them. */
  potato: boolean;
  groupRef: (group: THREE.Group | null) => void;
}) {
  const { t } = useLocale();
  const { invalidate } = useThree();
  const color = PLAYER_COLORS[seat];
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
      {(active || own) && (
        <PawnSign
          text={own ? t("Vous", "You") : null}
          color={color}
          playing={active}
          y={
            Math.max(PAWN_HEAD * scale, SIGN_HEIGHT) + (lifted ? SIGN_LIFT : 0)
          }
        />
      )}
      {/* The figurine faces the camera. */}
      <group rotation={[0, Math.PI / 4, 0]} scale={scale}>
        {solid ? (
          <SolidFigurine seat={seat} pawn={pawn} color={color} line={!potato} />
        ) : (
          <WaitingFigurine
            seat={seat}
            pawn={pawn}
            color={color}
            rim={!potato}
          />
        )}
      </group>
    </group>
  );
}
