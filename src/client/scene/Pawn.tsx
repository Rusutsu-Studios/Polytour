import { useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import type * as THREE from "three";
import type { PawnId } from "../../shared/board/index.js";
import type { Seat } from "../../shared/engine/index.js";
import { useLocale } from "../i18n.js";
import { PLAYER_COLORS } from "../ui/board-display.js";
import { LOT_TOP, type Vec3 } from "./board-layout.js";
import { pawnSignTexture } from "./board-textures.js";
import { forItsOwnOrder, onlyWhatShows } from "./painter.js";
import { type PawnPlace, pawnScale, pawnSpot } from "./pawn-places.js";
import { pieceOf } from "./pawns/files.js";
import { gloss } from "./pawns/gloss.js";
import { type Metal, metalFor } from "./pawns/paint.js";
import { pieceGeometry } from "./pawns/pieces.js";

// The base of a piece lies this far below its own origin.
const PAWN_BASE = 0.03;
/** The point of a sign over the head of a pawn, whatever its size. */
const SIGN_HEIGHT = 0.7;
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
/** Strength of a waiting pawn, and of one that stands before a name or a price. */
const SEE_THROUGH = 0.65;
const READ_THROUGH = 0.32;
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

/** World position of a pawn in one of the places of a space. */
export function pawnPosition(tile: number, place: PawnPlace): Vec3 {
  const [x, z] = pawnSpot(tile, place);
  return [x, LOT_TOP, z];
}

const FIGURE = "pawn-figure";
/**
 * The piece and its disc inside the group of a pawn. The scene sizes them for
 * the space they stand on; the sign beside them keeps its own size.
 */
export function pawnFigure(pawn: THREE.Group): THREE.Object3D {
  return pawn.getObjectByName(FIGURE) ?? pawn;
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
}: {
  text: string | null;
  seat: Seat;
  playing: boolean;
  place: NamePlace;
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
      position={[0, below ? 0 : SIGN_HEIGHT + lift + size * 0.3, 0]}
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

type Drawn = { geometry: THREE.BufferGeometry; metal: Metal };

/** The piece of a player in turn: one mesh in its own colours. */
function SolidPiece({ geometry, metal }: Drawn) {
  return (
    <mesh
      geometry={geometry}
      material={gloss(metal)}
      castShadow
      renderOrder={SOLID_ORDER}
    />
  );
}

/**
 * The piece of a waiting player: the same one, evenly see-through from its top to
 * its base, without any line around it.
 *
 * It is made of overlapping parts, so its nearest surface is found first, in a
 * pass that draws no colour: without it, the seats would show inside the car. That
 * pass is transparent too: drawn with the opaque meshes, it would hide the space
 * behind the pawn. It comes before every colour of the pawns, so of two
 * overlapping ones only the nearer one shows. A television can lose what it found: see
 * `onlyWhatShows`.
 */
function WaitingPiece({
  geometry,
  metal,
  hiding,
  shown,
}: Drawn & { hiding: boolean; shown: ReturnType<typeof onlyWhatShows> }) {
  return (
    <>
      <mesh geometry={geometry} castShadow renderOrder={SHAPE_ORDER}>
        <meshBasicMaterial
          transparent
          colorWrite={false}
          polygonOffset
          polygonOffsetFactor={1}
          polygonOffsetUnits={1}
        />
      </mesh>
      <mesh
        geometry={geometry}
        material={gloss(metal, hiding ? READ_THROUGH : SEE_THROUGH)}
        renderOrder={SEE_THROUGH_ORDER}
        {...shown}
      />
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
  hiding,
  opening,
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
  /** It stands before a printed name or price: more of it shows through. */
  hiding: boolean;
  /** Its place on Start, where the match begins; the scene moves it from there. */
  opening: PawnPlace;
  groupRef: (group: THREE.Group | null) => void;
}) {
  const { t } = useLocale();
  const { invalidate } = useThree();
  const color = PLAYER_COLORS[seat];
  const metal = metalFor(color);
  const [geometry, solidGeometry, shown] = useMemo(() => {
    const piece = pieceGeometry(pieceOf(pawn), color);
    return [piece, forItsOwnOrder(piece), onlyWhatShows(piece)];
  }, [pawn, color]);
  useEffect(
    () => () => {
      // Together: they share what the card holds.
      geometry.dispose();
      solidGeometry.dispose();
    },
    [geometry, solidGeometry],
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: another look needs a new frame.
  useEffect(() => {
    invalidate();
  }, [pawn, solid, hiding, invalidate]);
  return (
    <group
      ref={groupRef}
      name={`pawn-${seat}`}
      userData={{ seeThrough: !solid }}
      position={[...pawnPosition(0, opening)]}
    >
      {signed && (active || own) && (
        <PawnSign
          text={own ? t("Vous", "You") : null}
          seat={seat}
          playing={active}
          place={namePlace}
        />
      )}
      <group name={FIGURE} scale={pawnScale(opening.count)}>
        {active && (
          <mesh
            position={[0, PAWN_BASE + 0.016, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            renderOrder={SOLID_ORDER}
          >
            <circleGeometry args={[DISC, 28]} />
            <meshBasicMaterial color="#ffcf59" transparent toneMapped={false} />
          </mesh>
        )}
        {/* The piece faces the camera. */}
        <group position={[0, PAWN_BASE, 0]} rotation={[0, Math.PI / 4, 0]}>
          {solid ? (
            <SolidPiece geometry={solidGeometry} metal={metal} />
          ) : (
            <WaitingPiece
              geometry={geometry}
              metal={metal}
              hiding={hiding}
              shown={shown}
            />
          )}
        </group>
      </group>
    </group>
  );
}
