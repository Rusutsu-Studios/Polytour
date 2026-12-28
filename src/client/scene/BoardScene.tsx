import { Canvas, useFrame, useThree } from "@react-three/fiber";
import gsap from "gsap";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {
  BOARD_SIZE,
  type BoardRule,
  DECISION_TIMING,
  DEFAULT_PAWNS,
  ECONOMY,
  getBoard,
  type PawnId,
  SEATS,
} from "../../shared/board/index.js";
import type {
  GameConfig,
  GameEvent,
  KeepCard,
  PublicState,
  Seat,
} from "../../shared/engine/index.js";
import {
  boardRule,
  cityTopLevel,
  getProperty,
  legalActions,
  powerCutActive,
  propertyRefund,
  propertyRent,
  shieldActive,
} from "../../shared/engine/index.js";
import {
  type BoardCenter as BoardCenterId,
  DEFAULT_BOARD_CENTER,
} from "../board-center.js";
import { clampBoardZoom, useInterfaceZoom } from "../board-view.js";
import { chargeLevel, diceCharge } from "../dice-charge.js";
import type { AnimationContext, SceneAnimator } from "../director/director.js";
import { director, useDirector } from "../director/director.js";
import { stillPlayer } from "../director/stills.js";
import { isHandheld, onTelevision } from "../display.js";
import { en, useLocale } from "../i18n.js";
import type { ClientSettings } from "../settings/store.js";
import {
  money,
  PLAYER_COLORS,
  PLAYER_INKS,
  tileColor,
  tileName,
  tilePrice,
} from "../ui/board-display.js";
import Icon from "../ui/Icon.js";
import type { Spotlight } from "../ui/useSpotlight.js";
import "./BoardScene.css";
import "./three-console.js";
import { BoardCenter } from "./BoardCenter.js";
import {
  NAME_OPACITY,
  sideNamesGeometry,
  sideNamesTexture,
} from "./board-branding.js";
import {
  type BoardOrientation,
  type BoardPan,
  type BoardRoom,
  boardLean,
  boardScreenHit,
  boardViewRotation,
  DEFAULT_BOARD_ORIENTATION,
  frameBoard,
  initializeBoardCamera,
  nearestLot,
} from "./board-framing.js";
import {
  BASE_HALF,
  BOARD_BOTTOM,
  BOARD_HALF,
  BOARD_SEAM,
  BOARD_TOP,
  buildingBandZ,
  CAMERA_OFFSET,
  faceRotation,
  facingPlayer,
  INNER_HALF,
  isCorner,
  LAWN_HALF,
  LAWN_TOP,
  LOT_DEPTH,
  LOT_FLOOR,
  LOT_GAP,
  LOT_TOP,
  LOT_WIDTH,
  RIM_HALF,
  reserveAnchor,
  reserveSpot,
  saleQuotePoint,
  screenTop,
  seatFrame,
  startBankPoint,
  tileCenter,
  tilePoint,
  tileRotation,
  tileSize,
  touchesSideCorner,
  visibleFaces,
} from "./board-layout.js";
import {
  boardAmount,
  cornerTexture,
  FESTIVAL_COLORS,
  gainTexture,
  heldCardTexture,
  lotTexture,
  scoreTexture,
  shieldTexture,
} from "./board-textures.js";
import {
  BuildingBatch,
  type BuildingBatchHandle,
} from "./buildings/BuildingBatch.js";
import {
  type BuildingName,
  COUNTRY_HOUSES,
  hotelOf,
} from "./buildings/cities.js";
import {
  CashBundles,
  CashReserves,
  type CashReservesHandle,
} from "./CashReserves.js";
import ChampionshipMarker, {
  BUNTING_HALF,
  ChampionshipCup,
  championshipPole,
  championshipSpot,
} from "./ChampionshipMarker.js";
import { type CashTransfer, cashTransfer } from "./cash-transfer.js";
import { Downtown, type DowntownHandle } from "./Downtown.js";
import { diceThrow, flightPoint, throwReach } from "./dice-throw.js";
import { diceTotalSpot } from "./dice-total.js";
import { DiceTrail } from "./dice-trail.js";
import { GardenTrees } from "./GardenTrees.js";
import { Landmarks } from "./Landmarks.js";
import {
  basePaint,
  GROUND,
  laid,
  lotGeometry,
  PAINT,
  PRINT,
  standing,
} from "./layers.js";
import {
  KEY_DEPTH,
  KEY_RISE_STEPS,
  type LotKeys,
  lotKeys,
} from "./lot-keys.js";
import { parasolGeometry } from "./models.js";
import { outlineGeometry } from "./outline.js";
import { type NamePlace, Pawn, pawnFigure, pawnPosition } from "./Pawn.js";
import PickPin from "./PickPin.js";
import { Painter } from "./painter.js";
import { hidesPrint } from "./pawn-cover.js";
import { isSolid } from "./pawn-look.js";
import {
  ALONE,
  namedAbove,
  passingSpot,
  pawnPlaces,
  pawnScale,
  pawnSpot,
} from "./pawn-places.js";
import { ShadowDepth } from "./shadow-depth.js";
import {
  onSurprisePictures,
  type SurprisePictures,
  surprisePictures,
} from "./surprise-pictures.js";
import { AMBIENT, SHADES, SUN } from "./toon.js";
import { DICE_REST, DIE_WIDTH, TOTAL_SIZE } from "./town-layout.js";
import { sendFresh } from "./uploads.js";
import { useAmbientLife } from "./use-ambient-life.js";
import { type ShotSubject, useBoardShot } from "./use-board-shot.js";
import { useBoardView } from "./use-board-view.js";
import { useDisposable } from "./use-disposable.js";
import { useRedraw } from "./use-redraw.js";

// GSAP counts a frame of over half a second as a thirtieth: on a computer that
// draws that slowly, a roll of the dice would take half a minute.
const LONGEST_FRAME = 500;
gsap.ticker.lagSmoothing(LONGEST_FRAME, LONGEST_FRAME);

const DEFAULT_BOARD_ROTATION = new THREE.Quaternion();
type BoardHitTest = (x: number, y: number) => boolean;
type BoardProps = {
  state: PublicState | null;
  /** Frozen room rules for a lobby preview before the first game snapshot. */
  config?: GameConfig;
  selected: number | null;
  onSelect: (tile: number) => void;
  /** Legal spaces while the player answers a decision by clicking the board. */
  targets?: readonly number[] | null;
  picked?: number | null;
  pickKey?: string;
  pickSeat?: Seat;
  /** Another player's choice: what they may take, and what they look at. */
  watch?: {
    readonly seat: Seat;
    readonly targets: readonly number[];
    readonly tile: number | null;
  } | null;
  /** The spaces that won a finished match, while its board is looked at again. */
  won?: readonly number[] | null;
  /** One player's spaces, asked for from their panel: before any choice. */
  spotlight?: Spotlight | null;
  preview?: boolean;
  zoom?: number;
  onZoom?: (zoom: number) => void;
  viewResetKey?: number;
  interactiveZoom?: boolean;
  viewLocked?: boolean;
  rotation?: THREE.Quaternion;
  /** The part of the rotation around the board's own axis. */
  yaw?: number;
  /** And the part that tilts it toward the player. */
  pitch?: number;
  onBoardHitTest?: (test: BoardHitTest) => void;
  /** The part of the layer the page leaves to the board, on a phone. */
  room?: BoardRoom | null;
  /** A pawn sets off for this space. */
  onDeparture?: (tile: number) => void;
  onWebGlAvailableChange?: (available: boolean) => void;
  pan?: BoardPan;
  graphics?: Quality;
  /** What fills the middle of the board. */
  center?: BoardCenterId;
  saleSeat?: Seat;
  /** The properties chosen so far in this seat's forced sale. */
  saleSelected?: readonly number[];
  saleBlocked?: boolean;
  /** Everyone's figurine; also the people a lobby preview stands on Start. */
  pawns?: PawnChoice;
  /**
   * The players of this screen. The pawn of a player alone says "You"; the word
   * would name only one of two people who share the screen.
   */
  seatsHere?: readonly Seat[];
  /** A television speaks to the whole room: nobody on it is "You". */
  forRoom?: boolean;
};

export type PawnChoice = Readonly<Partial<Record<Seat, PawnId>>>;

function saleTargets(state: PublicState | null, seat?: Seat): number[] {
  if (seat === undefined || state?.pending?.kind !== "sell") return [];
  return legalActions(state, seat).flatMap((action) =>
    action.type === "Sell" ? [action.tile] : [],
  );
}

/** Null is inspection mode; even an empty array keeps a decision in choice mode. */
function choiceTargets(props: BoardProps): readonly number[] | null {
  if (props.preview) return null;
  if (props.targets != null) return props.targets;
  if (props.saleSeat !== undefined && props.state?.pending?.kind === "sell")
    return saleTargets(props.state, props.saleSeat);
  return null;
}

// THESIS: a printed property board seen from its Start corner, like the classic tabletop.
// OWN-WORLD: ivory lots with colored plots, big printed prices, a mown lawn, toy buildings.
// STORY: roll, travel left from Start, buy, build, collect; the server owns every rule.
// FIRST VIEWPORT: a diamond board between four corner players, the choice below it.
// FORM: large corners (a printed Start, three landmarks), seven deep lots per side, a town.

const DIE_SIZE = 0.6;
const DIE_SCALE = DIE_WIDTH / DIE_SIZE;
const DIE_REST_Y = LAWN_TOP + DIE_WIDTH / 2;
const DIE_REST = DICE_REST.map(([x, z]): [number, number, number] => [
  x,
  DIE_REST_Y,
  z,
]);
const DICE_DEFAULT_COLOR = "#d9473a";
/** The jump of the dice toward the next player: seconds in the air, and height. */
const DICE_PASS = { hop: 0.42, apart: 0.06, height: 0.42 } as const;
const UPRIGHT = new THREE.Vector3(0, 1, 0);
/** How far a die in the hand is above the lawn when it leaves. */
const DICE_HAND = 0.55;
/** The dice go back to their place when nobody throws them, in seconds. */
const DICE_DROP = 0.2;
const diceColor = (seat: Seat | null) =>
  seat == null ? DICE_DEFAULT_COLOR : PLAYER_COLORS[seat];
const [BANK_X, BANK_Z] = startBankPoint();
// Bank money leaves and lands just above the bank printed on Start.
const BANK_POSITION: readonly [number, number, number] = [
  BANK_X,
  LOT_TOP + 0.12,
  BANK_Z,
];

/** Holds a tumbling die on its lowest corner, so none sinks into the board. */
function keepDieOnBoard(die: THREE.Object3D) {
  die.updateMatrix();
  const matrix = die.matrix.elements;
  const reach =
    ((Math.abs(matrix[1]) + Math.abs(matrix[5]) + Math.abs(matrix[9])) *
      DIE_SIZE) /
    2;
  die.position.y = Math.max(die.position.y, LAWN_TOP + reach);
}

/**
 * The rim around the lots and the curb around the middle, with a hollow between.
 * The lawn only lies on the edge of the curb: a plate under all of it would come
 * through on a small board.
 */
function rimGeometry() {
  const height = BOARD_TOP - LOT_FLOOR;
  const square = (half: number) =>
    [
      [-half, -half],
      [half, -half],
      [half, half],
      [-half, half],
    ].map(([x, y]) => new THREE.Vector2(x, y));
  const frame = new THREE.Shape(square(RIM_HALF));
  frame.holes.push(new THREE.Path(square(BOARD_HALF - LOT_GAP / 2)));
  const curb = new THREE.Shape(square(INNER_HALF + LOT_GAP / 2));
  curb.holes.push(new THREE.Path(square(LAWN_HALF - 0.1)));
  return new THREE.ExtrudeGeometry([frame, curb], {
    depth: height,
    bevelEnabled: false,
  })
    .rotateX(-Math.PI / 2)
    .translate(0, LOT_FLOOR, 0);
}

function BoardBase({
  onRendered,
  boardRule,
  center,
  shadows,
}: {
  onRendered: () => void;
  boardRule: BoardRule;
  center: BoardCenterId;
  /** Whether the light casts any: without them, the clear layers have nothing to show. */
  shadows: boolean;
}) {
  const names = useDisposable(sideNamesTexture);
  const nameFaces = useDisposable(sideNamesGeometry);
  // A two-tone edge: a darker base under a lighter rim that frames the lots.
  const lower = BASE_HALF * 2;
  const rim = useDisposable(rimGeometry);
  const [paint] = useState(basePaint);
  return (
    <group>
      {/* It has no size: painted without the depth test, it only turns it on again. */}
      <mesh name="depth-test" renderOrder={PAINT.test} frustumCulled={false}>
        <planeGeometry args={[0, 0]} />
        <meshBasicMaterial depthTest={false} toneMapped={false} />
      </mesh>
      {/* The table: only the shadows on it show, over the page behind the board. */}
      {shadows && (
        <mesh
          position={[0, BOARD_BOTTOM - 0.002, 0]}
          receiveShadow
          renderOrder={onTelevision() ? PAINT.table : 0}
        >
          <boxGeometry args={[200, 0.002, 200]} />
          <shadowMaterial opacity={0.13} {...laid()} />
        </mesh>
      )}
      <mesh
        position={[0, (BOARD_BOTTOM + BOARD_SEAM) / 2, 0]}
        receiveShadow
        castShadow
        renderOrder={paint.order}
      >
        <boxGeometry args={[lower, BOARD_SEAM - BOARD_BOTTOM, lower]} />
        <meshStandardMaterial
          color="#a597ad"
          roughness={1}
          depthFunc={paint.depth}
        />
      </mesh>
      {/* Unlit: the names read the same on the side in the shade. */}
      <mesh name="side-names" geometry={nameFaces}>
        <meshBasicMaterial
          map={names}
          transparent
          opacity={NAME_OPACITY}
          toneMapped={false}
          {...PRINT}
        />
      </mesh>
      <mesh
        geometry={rim}
        receiveShadow
        castShadow
        renderOrder={PAINT.rim}
        onAfterRender={onRendered}
      >
        <meshStandardMaterial color="#e9e3ed" roughness={1} />
      </mesh>
      <BoardCenter center={center} boardRule={boardRule} shadows={shadows} />
    </group>
  );
}

/** The sides of a space end at its print: a gap would let the lawn through. */
const PRINT_TOP = LOT_TOP + 0.0015;

/** The print of a space that steps back: the finished board stays pleasant to read. */
const DIMMED = { choice: "#9d98a4", win: "#c6c1cf" } as const;

function TileFace({
  index,
  amount,
  owner,
  salary,
  onSelect,
  preview,
  dimmed,
  pickable,
  forSale,
  boardRule,
  unpowered,
  pictures,
}: {
  index: number;
  amount: number | null;
  owner: Seat | null;
  salary: number;
  onSelect: (tile: number) => void;
  preview?: boolean;
  /** Another space is meant: this one steps back, more for a choice. */
  dimmed: "choice" | "win" | null;
  /** A Power Cut darkens the lot until its owner's power returns. */
  unpowered: boolean;
  pickable: boolean;
  forSale: boolean;
  boardRule: BoardRule;
  /** For a Surprise space only: what is painted on its cards. */
  pictures: SurprisePictures | null;
}) {
  const { locale } = useLocale();
  const texture = useMemo(
    () =>
      isCorner(index)
        ? cornerTexture(index, locale, salary, boardRule)
        : lotTexture(index, {
            amount,
            owner,
            locale,
            forSale,
            boardRule,
            pictures,
          }),
    [index, amount, owner, locale, salary, forSale, boardRule, pictures],
  );
  useEffect(() => () => texture.dispose(), [texture]);
  const [x, z] = tileCenter(index);
  const [along, depth] = tileSize(index);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: R3F meshes are inspected with the accessible board controls.
    <mesh
      position={[x, PRINT_TOP, z]}
      rotation={[-Math.PI / 2, 0, faceRotation(index)]}
      receiveShadow
      renderOrder={PAINT.prints}
      onClick={(event) => {
        if (preview || !pickable) return;
        event.stopPropagation();
        onSelect(index);
      }}
      onPointerOver={(event) => {
        if (!pickable) return;
        event.stopPropagation();
        document.body.style.cursor = "pointer";
      }}
      onPointerOut={() => {
        if (pickable) document.body.style.cursor = "";
      }}
    >
      {/* Canvas width runs along play and its height toward the center. */}
      <planeGeometry args={[along - LOT_GAP, depth - LOT_GAP]} />
      {/* Multiplying the print keeps one texture per tile while choices dim others. */}
      <meshBasicMaterial
        map={texture}
        color={dimmed ? DIMMED[dimmed] : unpowered ? "#7f8bab" : "#ffffff"}
        toneMapped={false}
        {...GROUND}
      />
    </mesh>
  );
}

function BoardTiles({
  state,
  config,
  selected,
  onSelect,
  targets,
  won,
  spotlight,
  preview,
  saleSeat,
  saleBlocked,
}: BoardProps) {
  // The other spaces step back, whether for a choice, for the winning ones or
  // for those of one player.
  const shown = spotlight?.tiles ?? targets ?? won ?? null;
  const dim = targets && !spotlight ? "choice" : "win";
  const boardConfig = state?.config ?? config;
  const rule = boardConfig ? boardRule(boardConfig) : "country";
  const board = getBoard(rule);
  /** The space of each piece of the mesh, the furthest first on a television. */
  const pieces = useMemo(() => {
    if (!onTelevision()) return board;
    const near = ({ index }: (typeof board)[number]) => {
      const [x, z] = tileCenter(index);
      return x + z;
    };
    return [...board].sort((one, other) => near(one) - near(other));
  }, [board]);
  const mesh = useRef<THREE.InstancedMesh>(null);
  const body = useDisposable(lotGeometry);
  const transforms = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);
  const neutral = useMemo(() => new THREE.Color("#ece6ef"), []);
  useEffect(() => {
    if (targets == null || saleBlocked) document.body.style.cursor = "";
  }, [targets, saleBlocked]);
  useEffect(
    () => () => {
      document.body.style.cursor = "";
    },
    [],
  );
  useLayoutEffect(() => {
    if (!mesh.current) return;
    for (const [piece, tile] of pieces.entries()) {
      const [x, z] = tileCenter(tile.index);
      const [along, depth] = tileSize(tile.index);
      transforms.position.set(x, (LOT_FLOOR + PRINT_TOP) / 2, z);
      transforms.rotation.set(0, tileRotation(tile.index), 0);
      transforms.scale.set(
        along - LOT_GAP,
        PRINT_TOP - LOT_FLOOR,
        depth - LOT_GAP,
      );
      transforms.updateMatrix();
      mesh.current.setMatrixAt(piece, transforms.matrix);
      const owner = state ? getProperty(state, tile.index)?.owner : null;
      if (shown != null)
        color.set(
          shown.includes(tile.index)
            ? "#ffffff"
            : dim === "choice"
              ? "#747983"
              : "#a9a6b4",
        );
      else if (tile.index === selected) color.set("#ffd45e");
      else if (owner != null)
        color.set(PLAYER_COLORS[owner]).lerp(neutral, 0.35);
      else color.copy(neutral);
      mesh.current.setColorAt(piece, color);
    }
    mesh.current.instanceMatrix.needsUpdate = true;
    mesh.current.computeBoundingSphere();
    if (mesh.current.instanceColor)
      mesh.current.instanceColor.needsUpdate = true;
  }, [state, selected, dim, shown, transforms, color, neutral, pieces]);
  const salary = boardConfig?.startSalary ?? ECONOMY.startSalary;
  const pictures = useSyncExternalStore(onSurprisePictures, surprisePictures);
  return (
    <>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: R3F meshes are inspected with the accessible board controls. */}
      <instancedMesh
        ref={mesh}
        args={[body, undefined, board.length]}
        receiveShadow
        castShadow
        renderOrder={PAINT.lots}
        onClick={(event) => {
          const tile = pieces[event.instanceId ?? -1]?.index;
          if (
            preview ||
            tile === undefined ||
            (targets != null && (saleBlocked || !targets.includes(tile)))
          )
            return;
          event.stopPropagation();
          onSelect(tile);
        }}
      >
        <meshStandardMaterial roughness={1} />
      </instancedMesh>
      {board.map((tile) => {
        const property = state ? getProperty(state, tile.index) : null;
        const owner = property?.owner ?? null;
        return (
          <TileFace
            key={tile.index}
            index={tile.index}
            owner={owner}
            salary={salary}
            dimmed={!shown || shown.includes(tile.index) ? null : dim}
            unpowered={Boolean(
              state && property && powerCutActive(state, property),
            )}
            pickable={
              !preview &&
              (targets == null ||
                (!saleBlocked && targets.includes(tile.index)))
            }
            forSale={
              saleSeat !== undefined && Boolean(targets?.includes(tile.index))
            }
            boardRule={rule}
            pictures={tile.kind === "chance" ? pictures : null}
            amount={
              owner != null && state
                ? propertyRent(state, tile.index)
                : tilePrice(tile.index, state ?? (config ? { config } : null))
            }
            onSelect={onSelect}
            preview={preview}
          />
        );
      })}
    </>
  );
}

function TileFocus({
  state,
  selected,
  preview,
  targets,
  spotlight,
}: BoardProps) {
  const outlines = useMemo(
    () => ({
      lot: outlineGeometry(LOT_WIDTH, LOT_DEPTH, 0.06),
      corner: outlineGeometry(LOT_DEPTH, LOT_DEPTH, 0.07),
    }),
    [],
  );
  useEffect(
    () => () => {
      outlines.lot.dispose();
      outlines.corner.dispose();
    },
    [outlines],
  );
  if (preview) return null;
  const pending = state?.pending;
  const decisionTile = pending && "tile" in pending ? pending.tile : null;
  const focused = targets != null || spotlight ? [] : [decisionTile, selected];
  return (
    <group name="focused-spaces">
      {focused.map((tile, index) => {
        if (tile == null || (index === 1 && tile === decisionTile)) return null;
        const [x, z] = tileCenter(tile);
        return (
          <mesh
            key={tile}
            geometry={isCorner(tile) ? outlines.corner : outlines.lot}
            position={[x, LOT_TOP + 0.004, z]}
            rotation={[-Math.PI / 2, 0, tileRotation(tile)]}
            renderOrder={standing("marks", 2)}
          >
            <meshBasicMaterial
              color={
                index === 0 && pending ? PLAYER_COLORS[pending.seat] : "#e8a321"
              }
              toneMapped={false}
            />
          </mesh>
        );
      })}
    </group>
  );
}

/**
 * A construction animating on one tile: its buildings rise with progress.
 * An earthquake also shakes them sideways along the lot.
 */
type Growth = { tile: number; progress: number; shake?: number };
type TownsHandle = {
  draw: (state: PublicState | null, growth: Growth | null) => void;
};
// Each building starts slightly after the previous one, like a crew at work.
const GROWTH_STAGGER = 0.16;
const GROWTH_SPAN = 0.6;
const growthEase = gsap.parseEase("back.out(2.2)");
/** Where one, two and three houses stand along a lot. */
const HOUSE_SPOTS = [[0], [-0.2, 0.2], [-0.3, 0, 0.3]] as const;

function Towns({
  state,
  config,
  preview,
  handle,
}: Pick<BoardProps, "state" | "preview" | "config"> & {
  handle: { current: TownsHandle | null };
}) {
  const boardConfig = state?.config ?? config;
  const rule = boardConfig ? boardRule(boardConfig) : "country";
  const board = getBoard(rule);
  const maxLevel = boardConfig ? cityTopLevel(boardConfig) : 4;
  const batch = useRef<BuildingBatchHandle | null>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const draw = useCallback(
    (view: PublicState | null, growth: Growth | null) => {
      const buildings = batch.current;
      if (!buildings) return;
      buildings.begin();
      for (const tile of board) {
        if (tile.kind !== "city" && tile.kind !== "resort") continue;
        const property = view ? getProperty(view, tile.index) : null;
        const owner = property?.owner;
        // The lobby preview shows a busy board in the countries' colours.
        if (owner == null && !preview) continue;
        const level =
          owner != null ? (property?.level ?? 0) : 1 + (tile.index % maxLevel);
        const growing = growth?.tile === tile.index ? growth : null;
        const trim =
          owner != null
            ? PLAYER_COLORS[owner]
            : tileColor(tile.index, { boardRule: rule });
        // The door turns toward the camera.
        const [, faceZ] = visibleFaces(tile.index);
        const bandZ = buildingBandZ(tile.index);
        dummy.rotation.set(
          0,
          tileRotation(tile.index) + (faceZ > 0 ? 0 : Math.PI),
          0,
        );
        const place = (name: BuildingName, plotX: number, order = 0) => {
          let width = 1;
          let height = 1;
          if (growing) {
            const progress = THREE.MathUtils.clamp(
              (growing.progress - order * GROWTH_STAGGER) / GROWTH_SPAN,
              0,
              1,
            );
            if (progress === 0) return;
            // Overshoots, then settles: the building pops out of its plot.
            width = 0.7 + 0.3 * Math.min(1, progress * 1.6);
            height = Math.max(0.02, growthEase(progress));
          }
          const [x, z] = tilePoint(
            tile.index,
            plotX + (growing?.shake ?? 0),
            bandZ,
          );
          dummy.position.set(x, LOT_TOP, z);
          dummy.scale.set(width, height, width);
          dummy.updateMatrix();
          buildings.place(name, dummy.matrix, trim);
        };
        // A beach never builds: its bungalow says it has been bought.
        if (tile.kind === "resort") place("hut", 0.2);
        else if (level === 0) place("claim", 0);
        else if (level === 4) place(hotelOf(tile.index, rule), 0);
        else if (level === 5) place("landmark", 0);
        else
          for (const [order, x] of HOUSE_SPOTS[level - 1].entries())
            place(COUNTRY_HOUSES[tile.country], x, order);
      }
      buildings.commit();
    },
    [preview, dummy, board, rule, maxLevel],
  );
  useLayoutEffect(() => {
    handle.current = { draw };
    return () => {
      handle.current = null;
    };
  }, [handle, draw]);
  useLayoutEffect(() => draw(state, null), [state, draw]);
  return <BuildingBatch handle={batch} />;
}

// The parasol keeps its coral canvas on every beach: it says "beach", and the
// bungalow beside it says who bought it.
function ResortProps({ boardRule }: { boardRule: BoardRule }) {
  const parasols = useRef<THREE.InstancedMesh>(null);
  const geometry = useDisposable(parasolGeometry);
  const beaches = useMemo(
    () => getBoard(boardRule).filter((tile) => tile.kind === "resort"),
    [boardRule],
  );
  useLayoutEffect(() => {
    const mesh = parasols.current;
    if (!mesh) return;
    const transform = new THREE.Object3D();
    transform.scale.setScalar(0.8);
    for (const [index, tile] of beaches.entries()) {
      const [x, z] = tilePoint(
        tile.index,
        -0.28,
        buildingBandZ(tile.index) + screenTop(tile.index) * 0.04,
      );
      transform.position.set(x, LOT_TOP, z);
      transform.updateMatrix();
      mesh.setMatrixAt(index, transform.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [beaches]);
  return (
    <group name="parasols">
      <instancedMesh
        ref={parasols}
        args={[geometry, undefined, beaches.length]}
        castShadow
      >
        <meshToonMaterial gradientMap={SHADES} vertexColors />
      </instancedMesh>
    </group>
  );
}

function unitFrameGeometry(inset: number) {
  const shape = new THREE.Shape();
  shape.moveTo(-0.5, -0.5);
  shape.lineTo(0.5, -0.5);
  shape.lineTo(0.5, 0.5);
  shape.lineTo(-0.5, 0.5);
  shape.closePath();
  const hole = new THREE.Path();
  hole.moveTo(-inset, -inset);
  hole.lineTo(-inset, inset);
  hole.lineTo(inset, inset);
  hole.lineTo(inset, -inset);
  hole.closePath();
  shape.holes.push(hole);
  return new THREE.ShapeGeometry(shape);
}

const NO_TILES: readonly number[] = [];
/** The frame of a chosen lot, like everything that is selected. */
const PICKED = new THREE.Color("#ffc928");

/**
 * Legal spaces glow in the chooser's colour; a clicked one carries a pin and a
 * yellow frame. The spaces that won a match all wear that frame.
 */
function PickHighlights({
  state,
  targets,
  picked,
  color,
  watched = false,
  tagged = false,
  lowGraphics = false,
}: {
  state: PublicState | null;
  targets: readonly number[];
  picked: readonly number[];
  color: string;
  /** Someone else is choosing: their pin stands out over their own roofs. */
  watched?: boolean;
  /** No pins: a shop tag on each lot tells which ones are chosen, or all are. */
  tagged?: boolean;
  lowGraphics?: boolean;
}) {
  const { reducedMotion } = useDirector();
  const staticHighlights = reducedMotion || lowGraphics;
  const { invalidate } = useThree();
  const frames = useRef<THREE.InstancedMesh>(null);
  const fills = useRef<THREE.InstancedMesh>(null);
  const transform = useMemo(() => new THREE.Object3D(), []);
  const frame = useMemo(() => unitFrameGeometry(0.47), []);
  const fillMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
        toneMapped: false,
        ...laid(),
      }),
    [],
  );
  useEffect(
    () => () => {
      frame.dispose();
      fillMaterial.dispose();
    },
    [frame, fillMaterial],
  );
  useLayoutEffect(() => {
    fillMaterial.color.set(color);
    const outlines = frames.current;
    const glow = fills.current;
    if (!outlines || !glow) return;
    const open = new THREE.Color(color);
    targets.forEach((tile, index) => {
      const [x, z] = tileCenter(tile);
      const [along, depth] = tileSize(tile);
      transform.position.set(x, LOT_TOP + 0.0045, z);
      transform.rotation.set(-Math.PI / 2, 0, tileRotation(tile));
      transform.scale.set(along - LOT_GAP, depth - LOT_GAP, 1);
      transform.updateMatrix();
      outlines.setMatrixAt(index, transform.matrix);
      outlines.setColorAt(index, picked.includes(tile) ? PICKED : open);
      transform.position.y = LOT_TOP + 0.003;
      transform.updateMatrix();
      glow.setMatrixAt(index, transform.matrix);
    });
    outlines.count = glow.count = targets.length;
    outlines.instanceMatrix.needsUpdate = true;
    if (outlines.instanceColor) outlines.instanceColor.needsUpdate = true;
    glow.instanceMatrix.needsUpdate = true;
    outlines.computeBoundingSphere();
    glow.computeBoundingSphere();
    invalidate();
  }, [targets, picked, color, transform, fillMaterial, invalidate]);
  useFrame((frameState) => {
    const time = frameState.clock.elapsedTime;
    fillMaterial.opacity = staticHighlights
      ? 0.14
      : 0.06 + 0.13 * (0.5 + 0.5 * Math.sin(time * 4));
    // The board renders on demand; keep frames coming only while choosing.
    if (!staticHighlights) frameState.invalidate();
  });
  return (
    <>
      <instancedMesh
        ref={fills}
        args={[undefined, fillMaterial, BOARD_SIZE]}
        frustumCulled={false}
        renderOrder={standing("glow", 1)}
      >
        <planeGeometry />
      </instancedMesh>
      <instancedMesh
        ref={frames}
        args={[frame, undefined, BOARD_SIZE]}
        frustumCulled={false}
        renderOrder={standing("marks", 2)}
      >
        <meshBasicMaterial toneMapped={false} {...PRINT} />
      </instancedMesh>
      {!tagged &&
        picked.map((tile) => (
          <PickPin
            key={tile}
            tile={tile}
            owned={(state && getProperty(state, tile)?.owner) != null}
            color={color}
            watched={watched}
            still={staticHighlights}
          />
        ))}
    </>
  );
}

function pennantGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.5, 0);
  shape.lineTo(0.5, 0);
  shape.lineTo(0, -1);
  shape.closePath();
  return new THREE.ShapeGeometry(shape);
}

const GOLD_GARLAND = ["#ffd24a", "#f2a516", "#fff0b0"] as const;
const BUNTING_FLAGS = 7;
const BUNTING_HEIGHT = 0.62;
/** Beside a side corner, low enough to leave the rents behind it readable. */
const LOW_BUNTING_HEIGHT = 0.4;
const BUNTING_SAG = 0.08;

/** Tile-local z of a festival garland: the screen-top edge of the plot. */
function buntingZ(index: number) {
  return screenTop(index) * (LOT_DEPTH / 2 - 0.05);
}

/**
 * Festival cities keep their country colour; a garland of vivid pennants between
 * two masts marks the fête. A host without
 * a festival flies gold ones under the cup of `ChampionshipMarker`.
 * The rent multiplier lives in the inspector.
 */
/** A small shield floats over each property for as long as it is protected. */
function ShieldMarkers({ state }: { state: PublicState | null }) {
  const texture = useMemo(shieldTexture, []);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <>
      {state?.properties
        .filter((property) => shieldActive(state, property))
        .map((property) => {
          const [x, z] = tileCenter(property.tile);
          return (
            <sprite
              key={property.tile}
              position={[x, LOT_TOP + 0.8, z]}
              scale={[0.46, 0.52, 1]}
              renderOrder={4}
            >
              <spriteMaterial
                map={texture}
                transparent
                depthTest={false}
                toneMapped={false}
              />
            </sprite>
          );
        })}
    </>
  );
}

function FestivalMarkers({ state }: { state: PublicState | null }) {
  const masts = useRef<THREE.InstancedMesh>(null);
  const cords = useRef<THREE.InstancedMesh>(null);
  const flags = useRef<THREE.InstancedMesh>(null);
  const transform = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);
  const pennant = useMemo(pennantGeometry, []);
  const festivalKey = state
    ? [
        ...new Set([
          ...state.festivalTiles,
          ...(state.championshipHost ? [state.championshipHost.tile] : []),
        ]),
      ].join(",")
    : "";
  const festivals = useMemo(
    () => (festivalKey ? festivalKey.split(",").map(Number) : []),
    [festivalKey],
  );
  // A host without a festival of its own flies gold.
  const hostTile = state?.championshipHost?.tile ?? null;
  const golden =
    hostTile !== null && !state?.festivalTiles.includes(hostTile)
      ? hostTile
      : null;
  useEffect(() => () => pennant.dispose(), [pennant]);
  useLayoutEffect(() => {
    const mastMesh = masts.current;
    const cordMesh = cords.current;
    const flagMesh = flags.current;
    if (!mastMesh || !cordMesh || !flagMesh) return;
    let mastCount = 0;
    let cordCount = 0;
    let flagCount = 0;
    for (const tile of festivals) {
      const garland = tile === golden ? GOLD_GARLAND : FESTIVAL_COLORS;
      const angle = tileRotation(tile);
      const z = buntingZ(tile);
      const top = touchesSideCorner(tile) ? LOW_BUNTING_HEIGHT : BUNTING_HEIGHT;
      for (const side of [-1, 1]) {
        const [x, worldZ] = tilePoint(tile, side * BUNTING_HALF, z);
        transform.position.set(x, LOT_TOP + top / 2, worldZ);
        transform.rotation.set(0, 0, 0);
        transform.scale.set(1, top, 1);
        transform.updateMatrix();
        mastMesh.setMatrixAt(mastCount++, transform.matrix);
      }
      // Two straight cord halves meet at the sagging middle of the garland.
      for (const side of [-1, 1]) {
        const [x, worldZ] = tilePoint(tile, (side * BUNTING_HALF) / 2, z);
        transform.position.set(x, LOT_TOP + top - BUNTING_SAG / 2, worldZ);
        transform.rotation.set(
          0,
          angle,
          side * Math.atan2(BUNTING_SAG, BUNTING_HALF),
        );
        transform.scale.set(Math.hypot(BUNTING_HALF, BUNTING_SAG), 1, 1);
        transform.updateMatrix();
        cordMesh.setMatrixAt(cordCount++, transform.matrix);
      }
      for (let flag = 0; flag < BUNTING_FLAGS; flag++) {
        const along =
          -BUNTING_HALF * 0.86 +
          (flag * BUNTING_HALF * 1.72) / (BUNTING_FLAGS - 1);
        const [x, worldZ] = tilePoint(tile, along, z);
        const drop = BUNTING_SAG * (1 - Math.abs(along) / BUNTING_HALF);
        transform.position.set(x, LOT_TOP + top - drop, worldZ);
        transform.rotation.set(0, angle, 0);
        transform.scale.set(0.085, 0.11, 1);
        transform.updateMatrix();
        flagMesh.setMatrixAt(flagCount, transform.matrix);
        flagMesh.setColorAt(
          flagCount++,
          color.set(garland[(flag + tile) % garland.length]),
        );
      }
    }
    mastMesh.count = mastCount;
    cordMesh.count = cordCount;
    flagMesh.count = flagCount;
    for (const mesh of [mastMesh, cordMesh, flagMesh]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, [festivals, golden, transform, color]);
  return (
    <>
      <instancedMesh
        ref={masts}
        args={[undefined, undefined, 48]}
        castShadow
        renderOrder={standing("masts")}
      >
        <cylinderGeometry args={[0.012, 0.014, 1, 6]} />
        <meshToonMaterial gradientMap={SHADES} color="#b98a3e" />
      </instancedMesh>
      <instancedMesh
        ref={cords}
        args={[undefined, undefined, 48]}
        renderOrder={standing("cords")}
      >
        <boxGeometry args={[1, 0.006, 0.006]} />
        <meshBasicMaterial color="#6d5a3c" />
      </instancedMesh>
      <instancedMesh
        ref={flags}
        args={[pennant, undefined, 24 * BUNTING_FLAGS]}
        castShadow
        renderOrder={standing("flags")}
      >
        <meshBasicMaterial side={THREE.DoubleSide} toneMapped={false} />
      </instancedMesh>
    </>
  );
}

const PIP_COORDINATES: Record<number, [number, number][]> = {
  1: [[0, 0]],
  2: [
    [-1, -1],
    [1, 1],
  ],
  3: [
    [-1, -1],
    [0, 0],
    [1, 1],
  ],
  4: [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ],
  5: [
    [-1, -1],
    [1, -1],
    [0, 0],
    [-1, 1],
    [1, 1],
  ],
  6: [
    [-1, -1],
    [1, -1],
    [-1, 0],
    [1, 0],
    [-1, 1],
    [1, 1],
  ],
};
const DIE_FACES: {
  value: number;
  position: [number, number, number];
  rotation: [number, number, number];
}[] = [
  { value: 1, position: [0, 0.302, 0], rotation: [-Math.PI / 2, 0, 0] },
  { value: 6, position: [0, -0.302, 0], rotation: [Math.PI / 2, 0, 0] },
  { value: 2, position: [0, 0, 0.302], rotation: [0, 0, 0] },
  { value: 5, position: [0, 0, -0.302], rotation: [0, Math.PI, 0] },
  { value: 3, position: [0.302, 0, 0], rotation: [0, Math.PI / 2, 0] },
  { value: 4, position: [-0.302, 0, 0], rotation: [0, -Math.PI / 2, 0] },
];
function diceRotation(value: number) {
  if (value === 2) return [-Math.PI / 2, 0, 0];
  if (value === 3) return [0, 0, Math.PI / 2];
  if (value === 4) return [0, 0, -Math.PI / 2];
  if (value === 5) return [Math.PI / 2, 0, 0];
  if (value === 6) return [Math.PI, 0, 0];
  return [0, 0, 0];
}
function Die({
  groupRef,
  materialRef,
  pipMaterial,
  geometry,
  position,
}: {
  groupRef: (group: THREE.Group | null) => void;
  materialRef: (material: THREE.MeshToonMaterial | null) => void;
  pipMaterial: THREE.Material;
  geometry: THREE.BufferGeometry;
  position: readonly [number, number, number];
}) {
  const pips = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = pips.current;
    if (!mesh) return;
    // All 21 pips of a die share one draw call.
    const face = new THREE.Object3D();
    const pip = new THREE.Object3D();
    face.add(pip);
    let count = 0;
    for (const { value, position, rotation } of DIE_FACES) {
      face.position.set(...position);
      face.rotation.set(...rotation);
      for (const [x, y] of PIP_COORDINATES[value]) {
        pip.position.set(x * 0.15, y * 0.15, 0);
        face.updateMatrixWorld(true);
        mesh.setMatrixAt(count++, pip.matrixWorld);
      }
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, []);
  return (
    <group ref={groupRef} position={[...position]} scale={DIE_SCALE}>
      <mesh geometry={geometry} castShadow>
        <meshToonMaterial
          gradientMap={SHADES}
          ref={materialRef}
          color={DICE_DEFAULT_COLOR}
          // The sunlit faces cast the shadow. By default the far ones do, and
          // the one lying on the lawn left a bright line along the die.
          shadowSide={THREE.FrontSide}
        />
      </mesh>
      <instancedMesh
        ref={pips}
        args={[undefined, pipMaterial, 21]}
        renderOrder={PAINT.dots}
      >
        <circleGeometry args={[0.05, 14]} />
      </instancedMesh>
    </group>
  );
}

const KEEP_CARDS: readonly KeepCard[] = ["Guardian Angel", "Coupon", "Escape"];
const CASH_TRANSFER_BUNDLES = 3;

/** Kept Chance cards lie face up beside their holder's cash, one per card. */
function HeldCards({ state, card }: { state: PublicState; card: KeepCard }) {
  const cards = useRef<THREE.InstancedMesh>(null);
  const transform = useMemo(() => new THREE.Object3D(), []);
  const { invalidate } = useThree();
  const texture = useMemo(
    () => heldCardTexture(card, invalidate),
    [card, invalidate],
  );
  useEffect(() => () => texture.dispose(), [texture]);
  useLayoutEffect(() => {
    const mesh = cards.current;
    if (!mesh) return;
    let count = 0;
    const seats = state.players.map((player) => player.seat);
    for (const player of state.players) {
      const slot = player.heldCards.indexOf(card);
      if (player.bankrupt || slot < 0) continue;
      const { rotation } = reserveAnchor(player.seat);
      transform.position.set(
        ...reserveSpot(
          player.seat,
          seats,
          -0.86 - slot * 0.14,
          (slot - 0.3) * 0.44,
          BOARD_BOTTOM + 0.008 + slot * 0.006,
        ),
      );
      const turn = rotation + (slot ? -0.16 : 0.07);
      // Each picture stands upright for the default camera, like the coins.
      const upright = Math.sin(turn) + Math.cos(turn) >= 0;
      transform.rotation.set(0, upright ? turn : turn + Math.PI, 0);
      transform.updateMatrix();
      mesh.setMatrixAt(count++, transform.matrix);
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    invalidate();
  }, [state, card, transform, invalidate]);
  return (
    <instancedMesh
      ref={cards}
      args={[undefined, undefined, SEATS.length]}
      castShadow
      renderOrder={standing("cards")}
    >
      <boxGeometry args={[0.36, 0.012, 0.5]} />
      <meshToonMaterial gradientMap={SHADES} map={texture} />
    </instancedMesh>
  );
}

/** Where the cup starts from while no city hosts the championship. */
const STADIUM_TILE = 16;
const ISLAND_TILE = 8;

/** What the page leaves to the board, once its own stylesheet says so. */
function readRoom(layer: HTMLElement): BoardRoom | null {
  const piece = layer.parentElement?.querySelector(".board-room");
  if (!piece?.getClientRects().length) return null;
  const all = layer.getBoundingClientRect();
  const part = piece.getBoundingClientRect();
  return {
    top: Math.round(part.top - all.top),
    right: Math.round(all.right - part.right),
    bottom: Math.round(all.bottom - part.bottom),
    left: Math.round(part.left - all.left),
  };
}

/** The pan that brings a space to the middle of the board's room. */
function panTo(
  tile: number,
  rotation: THREE.Quaternion,
  bounds: THREE.Box3,
): BoardPan {
  const [x, z] = tileCenter(tile);
  const spot = new THREE.Vector3(x, LOT_TOP, z)
    .applyQuaternion(rotation)
    .applyMatrix4(
      initializeBoardCamera(new THREE.OrthographicCamera()).matrixWorldInverse,
    );
  return {
    x: (bounds.min.x + bounds.max.x) / 2 - spot.x,
    y: (bounds.min.y + bounds.max.y) / 2 - spot.y,
  };
}

function SceneContent(props: BoardProps) {
  const { state, preview, zoom = 1, pan, onBoardHitTest } = props;
  const { pawns: chosenPawns, spotlight, room, onDeparture } = props;
  const targets = choiceTargets(props);
  const seated = useMemo(() => {
    if (state && !preview) return state.players.map((player) => player.seat);
    if (chosenPawns) return SEATS.filter((seat) => chosenPawns[seat]);
    return SEATS.slice(0, ECONOMY.standardPlayers);
  }, [state, preview, chosenPawns]);
  const places = useMemo(
    () => (state && !preview ? pawnPlaces(state.players) : null),
    [state, preview],
  );
  const { starterHidden } = useDirector();
  const positionOf = (seat: Seat) =>
    state?.players.find((player) => player.seat === seat)?.position ?? 0;
  // Whoever decides now, even during somebody else's turn.
  const playing =
    !preview && !starterHidden && state?.status === "active"
      ? state.players.find(
          (player) => player.seat === (state.pending?.seat ?? state.activeSeat),
        )
      : undefined;
  const namePlaceOf = (seat: Seat): NamePlace => {
    const tile = positionOf(seat);
    if (!namedAbove(tile, places?.get(seat) ?? ALONE)) return "feet";
    const beside = playing?.seat !== seat && playing?.position === tile;
    return beside ? "high" : "head";
  };
  // A tray about the space of the player on this screen hangs its marker there.
  const pending = state?.pending;
  const marked =
    !preview &&
    pending &&
    props.seatsHere?.includes(pending.seat) &&
    "tile" in pending &&
    pending.tile === playing?.position
      ? pending.seat
      : null;
  // The names of the spaces to choose, and the price tags of a sale, take the
  // place of the chooser's own word.
  const selling = saleTargets(state, props.saleSeat).length > 0;
  const chooser = selling
    ? props.saleSeat
    : props.targets?.length
      ? props.pickSeat
      : undefined;
  const potato = props.graphics === "potato";
  const center = props.center ?? DEFAULT_BOARD_CENTER;
  const lowGraphics = (props.graphics ?? "high") !== "high";
  const rotation = props.rotation ?? DEFAULT_BOARD_ROTATION;
  const yaw = props.yaw ?? 0;
  const yawRef = useRef(yaw);
  yawRef.current = yaw;
  const pitch = props.pitch ?? 0;
  const totalSpot = useMemo(() => diceTotalSpot(pitch), [pitch]);
  const boardConfig = state?.config ?? props.config;
  const rule = boardConfig ? boardRule(boardConfig) : "country";
  const chosen =
    props.saleSeat !== undefined
      ? (props.saleSelected ?? [])
      : props.picked == null
        ? []
        : [props.picked];
  const { camera, scene, invalidate, size, gl, viewport } = useThree();
  const redraw = useRedraw();
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  const departure = useRef(onDeparture);
  departure.current = onDeparture;
  const life = useAmbientLife({ state, preview, lowGraphics });
  const pawns = useRef<(THREE.Group | null)[]>([]);
  const dice = useRef<(THREE.Group | null)[]>([]);
  const diceMaterials = useRef<(THREE.MeshToonMaterial | null)[]>([]);
  const trails = [
    useDisposable(() => new DiceTrail()),
    useDisposable(() => new DiceTrail()),
  ];
  const trailsRef = useRef(trails);
  const shadowDepth = useDisposable(() => new ShadowDepth());
  const painter = useDisposable(() => new Painter());
  const pipMaterial = useDisposable(
    () => new THREE.MeshBasicMaterial({ toneMapped: false, ...PRINT }),
  );
  const score = useRef<THREE.Sprite>(null);
  const scoreTextures = useRef(new Map<string, THREE.Texture>());
  const timelines = useRef(new Map<gsap.core.Timeline, () => void>());
  const towns = useRef<TownsHandle | null>(null);
  const reserves = useRef<CashReservesHandle | null>(null);
  const downtown = useRef<DowntownHandle | null>(null);
  const growth = useMemo(() => ({ tile: 0, progress: 0 }), []);
  /** Everything that stands on the spaces, except the pawns. */
  const lots = useRef<THREE.Group>(null);
  /** The spaces while a pawn walks over them, and the last one coming back. */
  const keys = useRef<LotKeys | null>(null);
  useFrame(() => keys.current?.hold());
  useFrame(({ gl }) => sendFresh(gl));
  const pulse = useRef<THREE.Mesh>(null);
  const destination = useRef<THREE.Mesh>(null);
  const destinationOutlines = useMemo(
    () => ({
      lot: outlineGeometry(LOT_WIDTH, LOT_DEPTH, 0.06),
      corner: outlineGeometry(LOT_DEPTH, LOT_DEPTH, 0.07),
    }),
    [],
  );
  useEffect(
    () => () => {
      destinationOutlines.lot.dispose();
      destinationOutlines.corner.dispose();
    },
    [destinationOutlines],
  );
  const sparks = useRef<THREE.InstancedMesh>(null);
  const sparkTransform = useMemo(() => new THREE.Object3D(), []);
  const sparkProgress = useMemo(() => ({ value: 0 }), []);
  const { locale } = useLocale();
  const localeRef = useRef(locale);
  localeRef.current = locale;
  const gain = useRef<THREE.Sprite>(null);
  const champion = useRef<THREE.Group>(null);
  const championFlight = useRef<THREE.Group>(null);
  const cashFlight = useRef<THREE.Group>(null);
  const cashBundles = useRef<THREE.InstancedMesh>(null);
  const cashTransform = useMemo(() => new THREE.Object3D(), []);
  const cashProgress = useMemo(() => ({ value: 0 }), []);
  const cashColor = useMemo(() => new THREE.Color(), []);
  const dieGeometry = useMemo(
    () => new RoundedBoxGeometry(DIE_SIZE, DIE_SIZE, DIE_SIZE, 4, 0.085),
    [],
  );
  const rendered = useRef(false);
  useEffect(
    () => () => {
      dieGeometry.dispose();
      for (const texture of scoreTextures.current.values()) texture.dispose();
      scoreTextures.current.clear();
    },
    [dieGeometry],
  );

  const shot = useBoardShot(
    Boolean(targets || spotlight || props.won) ||
      selling ||
      (pending != null &&
        "tile" in pending &&
        Boolean(props.seatsHere?.includes(pending.seat))),
  );
  // A small screen held in the hand: a television and a desktop never move, nor
  // does a view its player has locked.
  const near = useRef(false);
  near.current =
    !preview &&
    !props.forRoom &&
    !props.viewLocked &&
    (room !== null || isHandheld());
  const hudZoom = useInterfaceZoom();
  // biome-ignore lint/correctness/useExhaustiveDependencies: R3F resets the orthographic frustum on DPR changes; restore the board framing.
  useEffect(() => {
    if (camera instanceof THREE.OrthographicCamera) {
      const rest = frameBoard(
        camera,
        size.width,
        size.height,
        Boolean(preview),
        zoom,
        pan,
        hudZoom,
        rotation,
        room,
      );
      shot.restAt({ camera, rotation, zoom, pan: rest.pan, frame: rest.frame });
    }
    invalidate();
  }, [
    camera,
    size.width,
    size.height,
    viewport.dpr,
    zoom,
    pan,
    hudZoom,
    rotation,
    room,
    preview,
    shot,
    invalidate,
  ]);

  useEffect(() => {
    if (!onBoardHitTest) return;
    onBoardHitTest((x, y) => {
      const bounds = gl.domElement.getBoundingClientRect();
      return boardScreenHit(
        camera,
        bounds.width,
        bounds.height,
        x - bounds.left,
        y - bounds.top,
        rotation,
      );
    });
    return () => onBoardHitTest(() => false);
  }, [camera, gl, onBoardHitTest, rotation]);
  const spaceUnder = (event: MouseEvent) => {
    if (!(camera instanceof THREE.OrthographicCamera)) return null;
    const bounds = gl.domElement.getBoundingClientRect();
    return nearestLot(
      camera,
      bounds.width,
      bounds.height,
      event.clientX - bounds.left,
      event.clientY - bounds.top,
      rotation,
      targets ?? getBoard(boardConfig).map((_, index) => index),
      targets ? 30 : 14,
    );
  };
  // During a close-up the board goes back under the finger: the space it touched
  // is the one that was there.
  const touched = useRef<number | null>(null);
  const press = useRef<(event: PointerEvent) => void>(() => {});
  press.current = (event) => {
    touched.current = shot.on ? spaceUnder(event) : null;
  };
  const pick = useRef<(event: MouseEvent) => void>(() => {});
  pick.current = (event) => {
    // Only a choice waits for the table: a space can be read at any time.
    if (targets && props.saleBlocked) return;
    const tile = touched.current ?? (room ? spaceUnder(event) : null);
    if (tile === null) return;
    event.stopPropagation();
    props.onSelect(tile);
  };
  useEffect(() => {
    if (preview) return;
    // Before the meshes hear of it: they only answer for what is right under.
    const canvas = gl.domElement;
    // Safari says that a finger clicks like a mouse; it presses like a finger.
    let finger = false;
    const down = (event: PointerEvent) => {
      finger = event.pointerType === "touch";
      press.current(event);
    };
    const click = (event: MouseEvent) => {
      if (finger) pick.current(event);
    };
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("click", click);
    return () => {
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("click", click);
    };
  }, [gl, preview]);
  useEffect(() => {
    if (preview) return;
    let propertyEffectGeneration = 0;
    let cashEffectGeneration = 0;
    let settling: gsap.core.Tween | null = null;
    /** Whose colour the dice have, and their jump while they take it. */
    let diceSeat: Seat | null = null;
    let passing: gsap.core.Timeline | null = null;
    function showScore(roll: PublicState["lastRoll"]) {
      const sprite = score.current;
      if (!sprite) return;
      if (!roll) {
        sprite.visible = false;
        return;
      }
      const total = roll.dice[0] + roll.dice[1];
      const double = roll.dice[0] === roll.dice[1];
      const key = `${total}:${double}`;
      let texture = scoreTextures.current.get(key);
      if (!texture) {
        texture = scoreTexture(total, double);
        scoreTextures.current.set(key, texture);
      }
      sprite.material.map = texture;
      sprite.material.needsUpdate = true;
      sprite.scale.set(TOTAL_SIZE, TOTAL_SIZE, 1);
      sprite.visible = true;
    }
    /** The dice of a player who holds the roll button: how they lay before. */
    let held: {
      still: THREE.Quaternion[];
      inward: readonly [number, number];
    } | null = null;
    const tremble = new THREE.Quaternion();
    const leans = [
      new THREE.Vector3(1, 0, 0.4).normalize(),
      new THREE.Vector3(0.3, 0, 1).normalize(),
    ];
    /** They lean back and shake more and more, like dice in a closed hand. */
    function holdDice() {
      const charge = diceCharge.get();
      if (!held || !charge) return;
      const now = performance.now();
      const level = chargeLevel(charge, now);
      const time = now / 1000;
      const lift = Math.min(1, level * 7);
      const back = throwReach(level) * (1 - (1 - level) ** 2);
      const shake = lift * (0.015 + 0.05 * level);
      for (let index = 0; index < 2; index++) {
        const die = dice.current[index];
        if (!die) continue;
        const rest = DIE_REST[index];
        die.position.set(
          rest[0] - held.inward[0] * back + Math.sin(time * 61 + index) * shake,
          rest[1] +
            lift * (0.2 + 0.35 * level) +
            Math.sin(time * 53 + index * 2) * shake,
          rest[2] - held.inward[1] * back + Math.sin(time * 47 + index) * shake,
        );
        tremble.setFromAxisAngle(
          leans[index],
          Math.sin(time * 38 + index * 1.7) * lift * (0.05 + 0.2 * level),
        );
        die.quaternion.multiplyQuaternions(tremble, held.still[index]);
        keepDieOnBoard(die);
      }
      redraw();
    }
    function takeDice(seat: Seat) {
      restDice();
      held = {
        still: dice.current.map((die) =>
          (die ?? new THREE.Group()).quaternion.clone(),
        ),
        inward: throwDirection(seat),
      };
      gsap.ticker.add(holdDice);
    }
    /** Out of the hand, wherever they are; false when nobody held them. */
    function letGoOfDice() {
      if (!held) return false;
      gsap.ticker.remove(holdDice);
      held = null;
      return true;
    }
    /** Nobody threw them after all. */
    function dropDice() {
      const before = held;
      if (!before || !letGoOfDice()) return;
      const timeline = gsap.timeline({ onUpdate: redraw });
      for (const [index, die] of dice.current.entries()) {
        if (!die) continue;
        const [x, y, z] = DIE_REST[index];
        const from = die.quaternion.clone();
        const back = { share: 0 };
        timeline.to(
          die.position,
          { x, y, z, duration: DICE_DROP, ease: "power2.in" },
          0,
        );
        timeline.to(
          back,
          {
            share: 1,
            duration: DICE_DROP,
            ease: "power2.in",
            onUpdate: () => {
              die.quaternion.slerpQuaternions(
                from,
                before.still[index],
                back.share,
              );
            },
          },
          0,
        );
      }
      passing = timeline;
    }
    /** From the roller's side of the board to the middle, as the dice see it. */
    function throwDirection(seat: Seat): readonly [number, number] {
      const [boardX, boardZ] = seatFrame(seat).inward;
      const [x, , z] = facingPlayer([boardX, 0, boardZ], -yawRef.current);
      return [x, z];
    }
    /** The dice back on the lawn, in the colour they were taking. */
    function restDice() {
      dropDice();
      passing?.progress(1).kill();
      passing = null;
    }
    function paintDice(seat: Seat | null) {
      restDice();
      diceSeat = seat;
      for (const material of diceMaterials.current)
        material?.color.set(diceColor(seat));
      pipMaterial.color.set(PLAYER_INKS[seat ?? 0]);
    }
    /**
     * The dice jump and turn once around themselves while the next colour comes
     * up. The same face stays on top, so it never looks like a roll. Nothing
     * waits for it: a roll that comes sooner ends it.
     */
    function spinDice(seat: Seat | null, rate: number) {
      if (seat === diceSeat) return;
      restDice();
      diceSeat = seat;
      const timeline = gsap.timeline({ onUpdate: redraw });
      const { hop, apart, height } = DICE_PASS;
      const fade = { value: 0 };
      const inks = [
        ...diceMaterials.current.map((material) => ({
          color: material?.color,
          to: new THREE.Color(diceColor(seat)),
        })),
        {
          color: pipMaterial.color,
          to: new THREE.Color(PLAYER_INKS[seat ?? 0]),
        },
      ].map((ink) => ({ ...ink, from: ink.color?.clone() }));
      timeline.to(
        fade,
        {
          value: 1,
          duration: hop,
          ease: "sine.inOut",
          onUpdate: () => {
            for (const { color, from, to } of inks)
              if (from) color?.lerpColors(from, to, fade.value);
          },
        },
        apart / 2,
      );
      for (const [index, die] of dice.current.entries()) {
        if (!die) continue;
        const at = index * apart;
        const still = die.quaternion.clone();
        const turn = { angle: 0 };
        timeline.to(
          turn,
          {
            angle: Math.PI * 2,
            duration: hop,
            ease: "sine.inOut",
            onUpdate: () => {
              die.quaternion
                .setFromAxisAngle(UPRIGHT, turn.angle)
                .multiply(still);
            },
          },
          at,
        );
        timeline.to(
          die.position,
          {
            keyframes: [
              {
                y: DIE_REST_Y + height,
                duration: hop / 2,
                ease: "power2.out",
              },
              { y: DIE_REST_Y, duration: hop / 2, ease: "power2.in" },
            ],
          },
          at,
        );
      }
      timeline.timeScale(rate);
      passing = timeline;
    }
    /**
     * The dice wait in the colour of whoever plays; the last total goes away.
     * They jump to it at this `rate`, or have it at once without one.
     */
    function passDice(view: PublicState | null, rate?: number) {
      const roll = view?.lastRoll ?? null;
      const hidden = director.getSnapshot().starterHidden;
      const seat = hidden ? null : (view?.activeSeat ?? null);
      if (rate) spinDice(seat, rate);
      else paintDice(seat);
      showScore(roll?.seat === view?.activeSeat ? roll : null);
    }
    /** Outlines the space a thrown pawn is about to reach, in the roller's colour. */
    function markDestination(tile: number | null, seat: Seat) {
      const mark = destination.current;
      if (!mark) return;
      mark.visible = tile !== null;
      if (tile !== null) {
        const [x, z] = tileCenter(tile);
        mark.geometry = isCorner(tile)
          ? destinationOutlines.corner
          : destinationOutlines.lot;
        mark.position.set(x, LOT_TOP + 0.004, z);
        mark.rotation.set(-Math.PI / 2, 0, tileRotation(tile));
        if (mark.material instanceof THREE.MeshBasicMaterial)
          mark.material.color.set(PLAYER_COLORS[seat]);
      }
      invalidate();
    }
    function hideTrails() {
      for (const trail of trailsRef.current) trail.hide();
    }
    function snap(next: PublicState | null) {
      restKeys();
      restDice();
      hideTrails();
      if (destination.current) destination.current.visible = false;
      if (cashFlight.current) cashFlight.current.visible = false;
      const places = pawnPlaces(next?.players ?? []);
      for (const player of next?.players ?? []) {
        const pawn = pawns.current[player.seat];
        if (!pawn) continue;
        const place = places.get(player.seat) ?? ALONE;
        pawn.position.set(...pawnPosition(player.position, place));
        pawnFigure(pawn).scale.setScalar(pawnScale(place.count));
        pawn.scale.set(1, 1, 1);
        pawn.visible = !player.bankrupt;
      }
      for (let index = 0; index < 2; index++) {
        const die = dice.current[index];
        if (!die) continue;
        const rotation = diceRotation(next?.lastRoll?.dice[index] ?? index + 1);
        die.rotation.set(rotation[0], rotation[1], rotation[2]);
        die.position.set(...DIE_REST[index]);
      }
      passDice(next);
      towns.current?.draw(next, null);
      reserves.current?.draw(next, null);
      downtown.current?.draw(next, null);
      invalidate();
    }
    const pictures = stillPlayer(snap);
    function cancel() {
      pictures.stop();
      shot.cut();
      propertyEffectGeneration += 1;
      cashEffectGeneration += 1;
      for (const [timeline, done] of timelines.current) {
        timeline.kill();
        done();
      }
      timelines.current.clear();
      restKeys();
      restDice();
      hideTrails();
      if (pulse.current) pulse.current.visible = false;
      if (destination.current) destination.current.visible = false;
      if (sparks.current) sparks.current.visible = false;
      if (cashFlight.current) cashFlight.current.visible = false;
      if (champion.current) champion.current.visible = true;
      if (championFlight.current) championFlight.current.visible = false;
      invalidate();
    }
    function play(
      build: (timeline: gsap.core.Timeline) => void,
      context: AnimationContext,
    ) {
      return new Promise<void>((resolve) => {
        const timeline = gsap.timeline({
          paused: true,
          onUpdate: redraw,
          onComplete: () => {
            timelines.current.delete(timeline);
            resolve();
          },
        });
        timelines.current.set(timeline, resolve);
        build(timeline);
        timeline.timeScale(context.playbackRate);
        timeline.play();
      });
    }
    /** One hop's stretch in the air and squash on landing, inside its budget. */
    function squashHop(
      timeline: gsap.core.Timeline,
      pawn: THREE.Group,
      at: number,
      duration: number,
      landing: number,
    ) {
      const pose = (width: number, height: number, from: number, to: number) =>
        timeline.to(
          pawn.scale,
          {
            x: width,
            y: height,
            z: width,
            duration: (to - from) * duration,
            ease: "sine.inOut",
          },
          at + from * duration,
        );
      pose(0.93, 1.12, 0, 0.3);
      pose(1, 1, 0.3, landing - 0.06);
      pose(1.12, 0.84, landing - 0.06, landing + 0.06);
      pose(1, 1, landing + 0.06, Math.min(1, landing + 0.3));
    }
    /** Gives a figurine the size of those that share its space. */
    function resize(
      timeline: gsap.core.Timeline,
      pawn: THREE.Group,
      count: number,
      at: number,
      duration: number,
    ) {
      const size = pawnScale(count);
      timeline.to(
        pawnFigure(pawn).scale,
        { x: size, y: size, z: size, duration, ease: "sine.inOut" },
        at,
      );
    }
    /**
     * The others slide to the places they have once `mover` has gone or come:
     * they close up on the space it leaves and make room where it lands.
     */
    function shuffle(
      timeline: gsap.core.Timeline,
      next: PublicState,
      mover: Seat,
      when: (tile: number) => { at: number; duration: number },
    ) {
      const places = pawnPlaces(next.players);
      for (const { seat, position } of next.players) {
        const pawn = pawns.current[seat];
        const place = places.get(seat);
        if (seat === mover || !pawn || !place) continue;
        const [x, , z] = pawnPosition(position, place);
        const settled =
          pawnFigure(pawn).scale.x === pawnScale(place.count) &&
          Math.hypot(pawn.position.x - x, pawn.position.z - z) < 1e-6;
        if (settled) continue;
        const { at, duration } = when(position);
        timeline.to(pawn.position, { x, z, duration, ease: "sine.inOut" }, at);
        resize(timeline, pawn, place.count, at, duration);
      }
    }
    /** Every space, and the last pawn that walked, back in its place. */
    function restKeys() {
      settling?.progress(1).kill();
      settling = null;
      keys.current?.release();
      keys.current = null;
    }
    /** The last space of a walk brings the pawn back up with it. */
    function settleKey(
      tile: number,
      pawn: THREE.Group,
      height: number,
      rate: number,
    ) {
      const key = { offset: -KEY_DEPTH };
      settling = gsap.to(key, {
        offset: 0,
        duration: 0.3,
        ease: "back.out(1.4)",
        onUpdate: () => {
          keys.current?.move(tile, key.offset);
          pawn.position.y = height + key.offset;
          redraw();
        },
      });
      settling.timeScale(rate);
    }
    /** A "+400K" that floats up from a tile and fades when money is gained there. */
    async function showGain(
      tile: number,
      amount: number,
      context: AnimationContext,
    ) {
      const sprite = gain.current;
      if (!sprite) return;
      const text = `+${boardAmount(amount, localeRef.current)}`;
      const key = `gain:${text}`;
      let texture = scoreTextures.current.get(key);
      if (!texture) {
        texture = gainTexture(text);
        scoreTextures.current.set(key, texture);
      }
      const [x, z] = tileCenter(tile);
      sprite.material.map = texture;
      sprite.material.opacity = 0;
      sprite.material.needsUpdate = true;
      sprite.position.set(x, LOT_TOP + 0.9, z);
      sprite.scale.set(1.4, 0.47, 1);
      sprite.visible = true;
      await play((timeline) => {
        timeline.to(sprite.material, { opacity: 1, duration: 0.12 }, 0);
        timeline.to(
          sprite.position,
          { y: LOT_TOP + 2.3, duration: 1.4, ease: "power1.out" },
          0,
        );
        timeline.to(
          sprite.material,
          { opacity: 0, duration: 0.7, ease: "power1.in" },
          0.7,
        );
      }, context);
      sprite.visible = false;
      invalidate();
    }
    /** Eight sparks fly out of a lot as `sparkProgress` runs from 0 to 1. */
    function drawSparks(x: number, z: number, spread = 0.45, lift = 0.6) {
      const burst = sparks.current;
      if (!burst) return;
      const progress = sparkProgress.value;
      for (let index = 0; index < 8; index++) {
        const angle = (index * Math.PI) / 4;
        const radius = 0.16 + progress * spread;
        sparkTransform.position.set(
          x + Math.cos(angle) * radius,
          LOT_TOP + 0.1 + Math.sin(progress * Math.PI) * lift,
          z + Math.sin(angle) * radius,
        );
        sparkTransform.rotation.set(progress * Math.PI, angle, Math.PI / 4);
        sparkTransform.scale.setScalar(0.08 * (1 - progress));
        sparkTransform.updateMatrix();
        burst.setMatrixAt(index, sparkTransform.matrix);
      }
      burst.instanceMatrix.needsUpdate = true;
    }
    function paintEffect(ringColor: string, sparkColor: string) {
      const ring = pulse.current;
      const burst = sparks.current;
      if (ring?.material instanceof THREE.MeshBasicMaterial)
        ring.material.color.set(ringColor);
      if (burst?.material instanceof THREE.MeshBasicMaterial)
        burst.material.color.set(sparkColor);
    }
    /** A ring and a spark burst on one lot, where a card's effect lands. */
    async function flash(
      tile: number,
      ringColor: string,
      sparkColor: string,
      hold: number,
      context: AnimationContext,
    ) {
      const ring = pulse.current;
      const burst = sparks.current;
      if (!ring || !burst) return;
      const effectGeneration = ++propertyEffectGeneration;
      const [x, z] = tileCenter(tile);
      ring.position.set(x, LOT_TOP + 0.03, z);
      paintEffect(ringColor, sparkColor);
      ring.visible = burst.visible = true;
      await play((timeline) => {
        timeline.fromTo(
          ring.scale,
          { x: 0.1, y: 0.1, z: 0.1 },
          { x: 1.3, y: 1.3, z: 1.3, duration: 0.5, ease: "power2.out" },
        );
        timeline.fromTo(
          sparkProgress,
          { value: 0 },
          {
            value: 1,
            duration: 0.5,
            ease: "power2.out",
            onUpdate: () => drawSparks(x, z),
          },
          0,
        );
        timeline.set({}, {}, hold);
      }, context);
      if (effectGeneration === propertyEffectGeneration) {
        ring.visible = burst.visible = false;
        invalidate();
      }
    }
    /** The cup leaves the stadium or the old host and lands on the new one. */
    async function moveChampionship(
      host: NonNullable<PublicState["championshipHost"]>,
      context: AnimationContext,
    ) {
      const cup = championFlight.current;
      const ring = pulse.current;
      const burst = sparks.current;
      if (!cup || !ring || !burst) return;
      const effectGeneration = ++propertyEffectGeneration;
      const from = context.previous?.championshipHost?.tile ?? STADIUM_TILE;
      const [fromX, fromZ] = championshipSpot(from);
      const [x, z] = championshipSpot(host.tile);
      const rest = LOT_TOP + championshipPole(context.next, host.tile);
      cup.position.set(
        fromX,
        LOT_TOP + championshipPole(context.previous, from),
        fromZ,
      );
      cup.scale.setScalar(1);
      if (champion.current) champion.current.visible = false;
      cup.visible = true;
      ring.position.set(x, LOT_TOP + 0.03, z);
      paintEffect("#ffc21a", "#ffd84d");
      await play((timeline) => {
        const landing = 0.95;
        timeline.to(
          cup.scale,
          { x: 2, y: 2, z: 2, duration: 0.4, ease: "back.out" },
          0,
        );
        timeline.to(
          cup.position,
          { x, z, duration: landing - 0.2, ease: "power1.inOut" },
          0.2,
        );
        timeline.to(
          cup.position,
          { y: rest + 1.3, duration: 0.45, ease: "power2.out" },
          0,
        );
        timeline.to(
          cup.position,
          { y: rest, duration: landing - 0.5, ease: "power2.in" },
          0.5,
        );
        timeline.to(
          cup.scale,
          { x: 1, y: 1, z: 1, duration: 0.35, ease: "back.out(3)" },
          landing,
        );
        timeline.call(
          () => {
            ring.visible = burst.visible = true;
          },
          [],
          landing,
        );
        timeline.fromTo(
          ring.scale,
          { x: 0.1, y: 0.1, z: 0.1 },
          { x: 1.7, y: 1.7, z: 1.7, duration: 0.55, ease: "power2.out" },
          landing,
        );
        timeline.fromTo(
          sparkProgress,
          { value: 0 },
          {
            value: 1,
            duration: 0.6,
            ease: "power2.out",
            onUpdate: () => drawSparks(x, z, 0.7, 0.8),
          },
          landing,
        );
        timeline.set({}, {}, DECISION_TIMING.championshipAnimation / 1000);
      }, context);
      if (effectGeneration === propertyEffectGeneration) {
        ring.visible = burst.visible = false;
        invalidate();
      }
    }
    async function animateCash(
      transfer: CashTransfer | null,
      context: AnimationContext,
    ) {
      const flight = cashFlight.current;
      const bundles = cashBundles.current;
      if (!transfer || transfer.amount <= 0 || !flight || !bundles) return true;
      const generation = ++cashEffectGeneration;
      const lot = transfer.tile;
      const seats = context.next.players.map((player) => player.seat);
      const reserve = (
        seat: Seat | null,
      ): readonly [number, number, number] => {
        if (seat !== null)
          return reserveSpot(seat, seats, 0, 0, BOARD_BOTTOM + 0.2);
        if (lot === undefined) return BANK_POSITION;
        const [x, z] = tileCenter(lot);
        return [x, LOT_TOP + 0.12, z];
      };
      const from = reserve(transfer.from);
      const to = reserve(transfer.to);
      const count = Math.min(
        CASH_TRANSFER_BUNDLES,
        1 + Math.floor(Math.log10(1 + transfer.amount / 10_000)),
      );
      const identity = transfer.to ?? transfer.from;
      cashColor.set(identity === null ? "#ffcf59" : PLAYER_COLORS[identity]);
      bundles.count = count;
      for (let index = 0; index < count; index++)
        bundles.setColorAt(index, cashColor);
      if (bundles.instanceColor) bundles.instanceColor.needsUpdate = true;
      const updateCash = () => {
        for (let index = 0; index < count; index++) {
          const progress = THREE.MathUtils.clamp(
            (cashProgress.value - index * 0.1) / (1 - (count - 1) * 0.1),
            0,
            1,
          );
          const arc = Math.sin(progress * Math.PI);
          cashTransform.position.set(
            from[0] + (to[0] - from[0]) * progress,
            from[1] + 0.42 + (to[1] - from[1]) * progress + arc * 1.35,
            from[2] + (to[2] - from[2]) * progress,
          );
          cashTransform.rotation.set(
            arc * 0.22,
            progress * Math.PI + index * 0.3,
            0,
          );
          cashTransform.scale.setScalar(0.72 + arc * 0.28);
          cashTransform.updateMatrix();
          bundles.setMatrixAt(index, cashTransform.matrix);
        }
        bundles.instanceMatrix.needsUpdate = true;
        if (context.previous)
          reserves.current?.draw(context.previous, {
            next: context.next,
            progress: cashProgress.value,
          });
      };
      cashProgress.value = 0;
      updateCash();
      flight.visible = true;
      await play((timeline) => {
        timeline.to(cashProgress, {
          value: 1,
          duration: DECISION_TIMING.moneyAnimation / 1000,
          ease: "power1.inOut",
          onUpdate: updateCash,
        });
      }, context);
      // State recovery can resolve an older timeline after a newer one began.
      if (generation !== cashEffectGeneration) return false;
      flight.visible = false;
      invalidate();
      return true;
    }
    // The dice take the first player's colour once the wheel has named them.
    let starterHidden = director.getSnapshot().starterHidden;
    const stopWatching = director.subscribe(() => {
      const now = director.getSnapshot();
      if (starterHidden === now.starterHidden) return;
      starterHidden = now.starterHidden;
      if (starterHidden) return;
      passDice(now.viewState, now.reducedMotion ? undefined : 1);
      invalidate();
    });
    const unfollow = diceCharge.subscribe(() => {
      const charge = diceCharge.get();
      if (!charge) dropDice();
      else if (charge.thrown === null) takeDice(charge.seat);
    });
    /** What to show from closer: a piece on its way, or the space of an event. */
    function subjectOf(event: GameEvent): ShotSubject | null {
      switch (event.type) {
        case "PlayerMoved":
        case "SentToIsland":
          return pawns.current[event.seat];
        case "ChampionshipChanged":
          return event.host && championFlight.current;
        case "PropertyBought":
        case "PropertyUpgraded":
        case "PropertyDowngraded":
        case "PropertyGiven":
        case "BoughtOut":
        case "ShieldRaised":
        case "ShieldBroken":
        case "PowerCut":
          return event.tile;
        default:
          return null;
      }
    }
    const animator: SceneAnimator = {
      snap,
      cancel,
      animate: async (event, context) => {
        if (context.reducedMotion) return pictures.play(event, context);
        // The price rises from the city while its money flies to the seller.
        if (event.type === "PropertySold")
          void showGain(event.tile, event.amount, context);
        const rule = boardRule(context.next.config);
        const transfer = cashTransfer(event, rule);
        const subject = subjectOf(event);
        const comeCloser = () => {
          if (subject !== null && near.current && context.playbackRate === 1)
            shot.show(event, subject);
        };
        // The price of a space lands on it. All other money crosses the whole
        // board, and so do the dice and an exchange.
        if (subject !== null && transfer?.to === null) comeCloser();
        else if (
          transfer ||
          event.type === "DiceRolled" ||
          event.type === "PropertiesSwapped" ||
          context.playbackRate > 1
        )
          shot.leave();
        if (!(await animateCash(transfer, context))) return;
        comeCloser();
        // The outline of the space ahead stays through the walk and the
        // decision that opens there; any later event clears it.
        if (
          event.type !== "DiceRolled" &&
          event.type !== "PlayerMoved" &&
          event.type !== "SalaryPaid" &&
          event.type !== "TurnPhaseChanged" &&
          event.type !== "DecisionOpened"
        )
          markDestination(null, 0);
        if (event.type === "DiceRolled") {
          markDestination(null, event.seat);
          const arrival = context.upcoming.find(
            (upcoming) =>
              upcoming.type === "PlayerMoved" && upcoming.seat === event.seat,
          );
          // The roller shakes the dice on their side of the board, throws
          // them high across the lawn, lets them settle, then shows the total.
          // The dice live in a group that faces the player, not the board.
          const [inwardX, inwardZ] = throwDirection(event.seat);
          const shape = diceThrow(event.power);
          const budget = DECISION_TIMING.diceAnimation / 1000;
          const shake = 0.22;
          const throwTime = budget * 0.62;
          const reveal = shake + throwTime + 0.06;
          // Pulled back with the button, they leave from where they are.
          const pulled = diceCharge.get()?.seat === event.seat && letGoOfDice();
          diceCharge.clear();
          paintDice(event.seat);
          // Toward the camera, in the space of the dice: their trails face it.
          const view = cameraRef.current
            .getWorldDirection(new THREE.Vector3())
            .negate();
          const space = dice.current[0]?.parent;
          if (space)
            view.applyQuaternion(
              space.getWorldQuaternion(new THREE.Quaternion()).invert(),
            );
          const sprite = score.current;
          if (sprite) sprite.visible = false;
          await play((timeline) => {
            for (let index = 0; index < 2; index++) {
              const die = dice.current[index];
              if (!die) continue;
              const rest = DIE_REST[index];
              const target = diceRotation(event.dice[index]);
              const start = shake + index * 0.07;
              const hand = new THREE.Vector3(
                rest[0] - inwardX * shape.reach,
                rest[1] + DICE_HAND,
                rest[2] - inwardZ * shape.reach,
              );
              const lying = new THREE.Vector3(...rest);
              const trail = trailsRef.current[index];
              trail.paint(PLAYER_COLORS[event.seat]);
              if (pulled)
                timeline.to(
                  die.position,
                  {
                    x: hand.x,
                    y: hand.y,
                    z: hand.z,
                    duration: start,
                    ease: "sine.inOut",
                  },
                  0,
                );
              else {
                timeline.set(
                  die.position,
                  { x: hand.x, y: hand.y, z: hand.z },
                  0,
                );
                timeline.set(die.rotation, { x: 0.3, y: index, z: -0.2 }, 0);
              }
              timeline.to(
                die.rotation,
                {
                  keyframes: [
                    { z: 0.25, duration: shake / 3 },
                    { z: -0.25, duration: shake / 3 },
                    { z: 0, duration: shake / 3 },
                  ],
                  ease: "sine.inOut",
                },
                0,
              );
              const flight = { share: 0 };
              timeline.to(
                flight,
                {
                  share: 1,
                  duration: throwTime,
                  ease: "none",
                  onUpdate: () => {
                    flightPoint(
                      die.position,
                      hand,
                      lying,
                      shape.height,
                      flight.share,
                    );
                    trail.draw(shape, hand, lying, flight.share, view);
                  },
                },
                start,
              );
              timeline.to(
                die.rotation,
                {
                  x: target[0] + Math.PI * 2 * shape.turns[0],
                  y: target[1] + Math.PI * 2 * shape.turns[1],
                  z: target[2] + Math.PI * 2 * shape.turns[2],
                  duration: throwTime,
                  ease: "power3.out",
                  // Runs after the flight above has set the height.
                  onUpdate: keepDieOnBoard,
                  onUpdateParams: [die],
                },
                start,
              );
            }
            if (arrival?.type === "PlayerMoved")
              timeline.call(
                () => markDestination(arrival.position, event.seat),
                [],
                reveal,
              );
            if (sprite) {
              timeline.call(
                () => {
                  showScore({ seat: event.seat, dice: event.dice });
                  context.reveal();
                },
                [],
                reveal,
              );
              timeline.fromTo(
                sprite.scale,
                { x: 0.2, y: 0.2 },
                {
                  x: TOTAL_SIZE,
                  y: TOTAL_SIZE,
                  duration: 0.3,
                  ease: "back.out(2.6)",
                  immediateRender: false,
                },
                reveal,
              );
            }
            // Hold the total long enough to read before the pawn sets off.
            timeline.set({}, {}, budget);
          }, context);
        } else if (event.type === "PlayerMoved") {
          departure.current?.(event.position);
          const pawn = pawns.current[event.seat];
          if (!pawn) return;
          restKeys();
          const before = context.previous?.players.find(
            (player) => player.seat === event.seat,
          );
          const stop =
            pawnPlaces(context.next.players).get(event.seat) ?? ALONE;
          const occupied = new Set(
            context.next.players
              .filter(({ seat, bankrupt }) => seat !== event.seat && !bankrupt)
              .map(({ position }) => position),
          );
          const from = event.from ?? before?.position ?? 0;
          const steps = event.steps ?? (event.position - from + 32) % 32;
          // The salary is paid the moment the pawn reaches Start, not when
          // the walk ends.
          const pending: Promise<unknown>[] = [];
          let paid = false;
          let walked: LotKeys | null = null;
          const paySalary = () => {
            const salary = context.salary;
            if (!salary || paid) return;
            paid = true;
            if (!salary.settle()) return;
            pending.push(
              animateCash(cashTransfer(salary.event, rule), context),
              showGain(0, salary.event.amount, context),
            );
          };
          await play((timeline) => {
            if (steps === 0) {
              // A move without a route: one long leap to the destination.
              const [x, y, z] = pawnPosition(event.position, stop);
              const half = DECISION_TIMING.jumpAnimation / 2000;
              resize(timeline, pawn, stop.count, half, half);
              shuffle(timeline, context.next, event.seat, (tile) => ({
                at: tile === event.position ? half : 0,
                duration: half,
              }));
              timeline.to(pawn.position, {
                x,
                z,
                duration: half * 2,
                ease: "power2.inOut",
              });
              timeline.to(
                pawn.position,
                { y: y + 1.6, duration: half, ease: "power2.out" },
                0,
              );
              timeline.to(
                pawn.position,
                { y, duration: half, ease: "bounce.out" },
                half,
              );
              squashHop(timeline, pawn, 0, half * 2, 0.68);
              timeline.call(paySalary, [], half * 2);
            } else {
              // A board-game walk: one hop per tile, a settle on the last.
              // It touches the middle of each, goes round whoever stands there,
              // and lands among those of the last one, who make room for it.
              // World Tour and card moves follow the same way past Start,
              // hopping faster and lower to fit the longest dice walk.
              const count = Math.abs(steps);
              const pace =
                Math.min(
                  DECISION_TIMING.stepAnimation,
                  DECISION_TIMING.walkAnimation / count,
                ) / DECISION_TIMING.stepAnimation;
              const duration = (DECISION_TIMING.stepAnimation / 1000) * pace;
              const lift = 0.5 * pace;
              // Each space goes down under the pawn, then springs back up as it
              // leaves, one after the other like the keys of a piano.
              const offsets = Array.from({ length: BOARD_SIZE }, () => 0);
              walked = keys.current = lots.current
                ? lotKeys(
                    lots.current,
                    pawns.current.filter(
                      (other): other is THREE.Group =>
                        other !== null && other !== pawn,
                    ),
                  )
                : null;
              const landing = (count - 1) * duration;
              if (count > 1) resize(timeline, pawn, 1, 0, duration);
              resize(timeline, pawn, stop.count, landing, duration);
              shuffle(timeline, context.next, event.seat, (tile) => ({
                at: tile === event.position ? landing : 0,
                duration,
              }));
              for (let step = 1; step <= count; step++) {
                const tile =
                  (((from + step * Math.sign(steps)) % 32) + 32) % 32;
                const last = step === count;
                const y = LOT_TOP;
                const [x, z] = last
                  ? pawnSpot(tile, stop)
                  : passingSpot(tile, occupied.has(tile));
                const at = (step - 1) * duration;
                if (tile === 0)
                  timeline.call(paySalary, [], at + duration * 0.9);
                timeline.to(
                  pawn.position,
                  { x, z, duration: duration * 0.9, ease: "sine.inOut" },
                  at,
                );
                timeline.to(
                  pawn.position,
                  {
                    y: y + lift,
                    duration: duration * 0.42,
                    ease: "power2.out",
                  },
                  at,
                );
                timeline.to(
                  pawn.position,
                  { y, duration: duration * 0.46, ease: "power2.in" },
                  at + duration * 0.42,
                );
                squashHop(timeline, pawn, at, duration, 0.9);
                const press = { duration: duration * 0.12, ease: "power1.out" };
                const onUpdate = () => keys.current?.move(tile, offsets[tile]);
                timeline.to(
                  pawn.position,
                  { y: y - KEY_DEPTH, ...press },
                  at + duration * 0.88,
                );
                timeline.to(
                  offsets,
                  { [tile]: -KEY_DEPTH, onUpdate, ...press },
                  at + duration * 0.88,
                );
                if (!last) {
                  // Two or three keys are on their way up at once, all of them
                  // home when the walk ends.
                  const rise =
                    duration * Math.min(KEY_RISE_STEPS, count - step);
                  timeline.to(
                    offsets,
                    {
                      [tile]: 0,
                      onUpdate,
                      duration: rise,
                      ease: "sine.inOut",
                    },
                    at + duration,
                  );
                }
              }
            }
          }, context);
          // A walk that was cut short left its spaces in their place already.
          if (walked && walked === keys.current)
            settleKey(event.position, pawn, LOT_TOP, context.playbackRate);
          paySalary();
          await Promise.all(pending);
        } else if (
          event.type === "SentToIsland" ||
          event.type === "PlayerBankrupt"
        ) {
          if (event.type === "SentToIsland") departure.current?.(ISLAND_TILE);
          const pawn = pawns.current[event.seat];
          if (!pawn) return;
          if (event.type === "PlayerBankrupt")
            await play((timeline) => {
              timeline.to(pawn.scale, {
                y: 0,
                x: 0.1,
                z: 0.1,
                duration: 0.45,
                ease: "power2.in",
              });
              shuffle(timeline, context.next, event.seat, () => ({
                at: 0.3,
                duration: 0.3,
              }));
            }, context);
          else {
            restKeys();
            const player = context.next.players.find(
              ({ seat }) => seat === event.seat,
            );
            const place =
              pawnPlaces(context.next.players).get(event.seat) ?? ALONE;
            pawn.position.set(...pawnPosition(player?.position ?? 0, place));
            pawnFigure(pawn).scale.setScalar(pawnScale(place.count));
            const landing = pawn.position.y;
            await play((timeline) => {
              timeline.fromTo(
                pawn.position,
                { y: landing + 1.6 },
                {
                  y: landing,
                  duration: DECISION_TIMING.islandAnimation / 1000,
                  ease: "bounce.out",
                },
              );
              shuffle(timeline, context.next, event.seat, () => ({
                at: 0,
                duration: 0.3,
              }));
            }, context);
          }
        } else if (
          event.type === "PropertyBought" ||
          event.type === "PropertyUpgraded" ||
          event.type === "BoughtOut"
        ) {
          const ring = pulse.current;
          if (!ring) return;
          const effectGeneration = ++propertyEffectGeneration;
          const [x, z] = tileCenter(event.tile);
          ring.position.set(x, LOT_TOP + 0.03, z);
          const owner = getProperty(context.next, event.tile)?.owner;
          paintEffect(
            owner == null ? "#ffda72" : PLAYER_COLORS[owner],
            "#ffcf59",
          );
          ring.visible = true;
          const burst = sparks.current;
          if (burst) burst.visible = true;
          const updateSparks = () => drawSparks(x, z);
          const before = context.previous
            ? getProperty(context.previous, event.tile)
            : null;
          const after = getProperty(context.next, event.tile);
          // New houses rise one after another on their plot, a beach raises
          // its bungalow the moment it is taken, and bare land its flag; the
          // view shows the next state on this tile while it is being built.
          const builds =
            getBoard(context.next.config)[event.tile].kind === "resort"
              ? after?.owner != null
              : event.type !== "BoughtOut" &&
                getBoard(context.next.config)[event.tile].kind === "city" &&
                ((after?.level ?? 0) > (before?.level ?? 0) ||
                  (before?.owner == null && after?.owner != null));
          // The town plot answers every change of owner or level.
          const rebuilds =
            before?.owner !== after?.owner || before?.level !== after?.level;
          const drawGrowth = () => {
            if (builds) towns.current?.draw(context.next, growth);
            if (rebuilds) downtown.current?.draw(context.next, growth);
          };
          growth.tile = event.tile;
          growth.progress = 0;
          drawGrowth();
          const budget = DECISION_TIMING.propertyAnimation / 1000;
          await play((timeline) => {
            timeline.fromTo(
              ring.scale,
              { x: 0.1, y: 0.1, z: 0.1 },
              { x: 1.3, y: 1.3, z: 1.3, duration: 0.55, ease: "power2.out" },
            );
            if (builds || rebuilds)
              timeline.to(
                growth,
                {
                  progress: 1,
                  duration: budget * 0.85,
                  ease: "none",
                  onUpdate: drawGrowth,
                },
                0.1,
              );
            timeline.fromTo(
              sparkProgress,
              { value: 0 },
              {
                value: 1,
                duration: 0.6,
                ease: "power2.out",
                onUpdate: updateSparks,
              },
              builds ? 0.35 : 0,
            );
            timeline.set({}, {}, budget);
          }, context);
          // A cancelled handler may resume after the next effect has started.
          if (effectGeneration === propertyEffectGeneration) {
            ring.visible = false;
            if (burst) burst.visible = false;
            invalidate();
          }
        } else if (event.type === "PropertyDowngraded") {
          // Earthquake: the city shakes on its lot, sinks into a cloud of
          // dust, then whatever still stands rises again. The roofs keep the
          // owner's colour, so everyone sees whose city was hit.
          const ring = pulse.current;
          const burst = sparks.current;
          if (!ring || !burst) return;
          const effectGeneration = ++propertyEffectGeneration;
          const [x, z] = tileCenter(event.tile);
          const wreck = { tile: event.tile, progress: 1, shake: 0, time: 0 };
          const drawWreck = () =>
            towns.current?.draw(context.previous ?? context.next, wreck);
          const drawRemains = () => towns.current?.draw(context.next, growth);
          ring.position.set(x, LOT_TOP + 0.03, z);
          paintEffect("#e5533d", "#b9a58b");
          ring.visible = true;
          drawWreck();
          await play((timeline) => {
            timeline.fromTo(
              ring.scale,
              { x: 0.1, y: 0.1, z: 0.1 },
              { x: 1.4, y: 1.4, z: 1.4, duration: 0.7, ease: "power2.out" },
            );
            timeline.to(
              wreck,
              {
                time: 1,
                duration: 0.8,
                ease: "none",
                onUpdate: () => {
                  wreck.shake =
                    Math.sin(wreck.time * Math.PI * 12) *
                    0.06 *
                    (1 - wreck.time);
                  drawWreck();
                },
              },
              0,
            );
            timeline.call(
              () => {
                burst.visible = true;
              },
              [],
              0.8,
            );
            timeline.to(
              wreck,
              {
                progress: 0,
                duration: 0.6,
                ease: "power2.in",
                onUpdate: drawWreck,
              },
              0.8,
            );
            timeline.fromTo(
              sparkProgress,
              { value: 0 },
              {
                value: 1,
                duration: 0.9,
                ease: "power2.out",
                onUpdate: () => drawSparks(x, z, 0.6, 0.3),
              },
              0.8,
            );
            timeline.call(
              () => {
                growth.tile = event.tile;
                growth.progress = 0;
                drawRemains();
              },
              [],
              1.45,
            );
            timeline.to(
              growth,
              {
                progress: 1,
                duration: 0.5,
                ease: "none",
                onUpdate: drawRemains,
              },
              1.45,
            );
            timeline.set({}, {}, DECISION_TIMING.wreckAnimation / 1000);
          }, context);
          if (effectGeneration === propertyEffectGeneration) {
            ring.visible = burst.visible = false;
            invalidate();
          }
        } else if (
          event.type === "ShieldRaised" ||
          event.type === "ShieldBroken"
        ) {
          await flash(
            event.tile,
            "#5cb4e6",
            event.type === "ShieldRaised" ? "#ffffff" : "#bfe3f7",
            DECISION_TIMING.propertyAnimation / 1000,
            context,
          );
        } else if (event.type === "PropertySold") {
          // The sold buildings sink back into the ground, in the seller's ring.
          const sunk = { tile: event.tile, progress: 1, shake: 0, time: 0 };
          await Promise.all([
            play((timeline) => {
              timeline.to(sunk, {
                progress: 0,
                duration: (DECISION_TIMING.propertyAnimation / 1000) * 0.7,
                ease: "power2.in",
                onUpdate: () =>
                  towns.current?.draw(context.previous ?? context.next, sunk),
              });
            }, context),
            flash(
              event.tile,
              PLAYER_COLORS[event.seat],
              "#ffcf59",
              DECISION_TIMING.propertyAnimation / 1000,
              context,
            ),
          ]);
        } else if (event.type === "TurnAdvanced") {
          passDice(context.next, context.playbackRate);
          invalidate();
        } else if (event.type === "ChampionshipChanged") {
          if (event.host) await moveChampionship(event.host, context);
        } else if (event.type === "PropertyGiven") {
          towns.current?.draw(context.next, null);
          await flash(
            event.tile,
            PLAYER_COLORS[event.to],
            "#ffcf59",
            DECISION_TIMING.propertyAnimation / 1000,
            context,
          );
        } else if (event.type === "PowerCut") {
          await flash(
            event.tile,
            "#24435a",
            "#ffd35c",
            DECISION_TIMING.propertyAnimation / 1000,
            context,
          );
        } else if (event.type === "PropertiesSwapped") {
          // Both cities change roofs at once; a ring in each new owner's
          // colour marks one lot after the other.
          towns.current?.draw(context.next, null);
          const half = DECISION_TIMING.propertyAnimation / 2000;
          await flash(
            event.tile,
            PLAYER_COLORS[event.otherSeat],
            "#ffcf59",
            half,
            context,
          );
          await flash(
            event.otherTile,
            PLAYER_COLORS[event.seat],
            "#ffcf59",
            half,
            context,
          );
        }
      },
    };
    const unregister = director.register({
      ...animator,
      // The view goes back after the event, which never waits for it.
      animate: async (event, context) => {
        await animator.animate(event, context);
        shot.end(event);
      },
    });
    return () => {
      stopWatching();
      unregister();
      unfollow();
      letGoOfDice();
    };
  }, [
    preview,
    invalidate,
    redraw,
    growth,
    sparkProgress,
    sparkTransform,
    cashProgress,
    cashTransform,
    cashColor,
    destinationOutlines,
    pipMaterial,
    shot,
  ]);

  useLayoutEffect(() => {
    // The travelling cup hands over to the marker of the state now shown.
    if (champion.current) champion.current.visible = true;
    if (championFlight.current) championFlight.current.visible = false;
    if (state || preview) invalidate();
  }, [state, preview, invalidate]);
  // At every render, after the pieces it adds have their colours.
  useLayoutEffect(() => {
    if (!lowGraphics) shadowDepth.give(scene);
    const board = scene.getObjectByName("board-user-view");
    if (board && onTelevision()) painter.look(board);
  });
  useLayoutEffect(() => {
    // Every board is a new WebGL context, with some forty shaders to build. The
    // first frame would wait for them one after the other; asked for together
    // before it, the driver builds them side by side.
    gl.compile(scene, camera);
  }, [gl, scene, camera]);
  useEffect(() => {
    gl.setClearColor("#000000", 0);
  }, [gl]);
  return (
    <>
      <ambientLight {...AMBIENT} />
      <directionalLight
        {...SUN}
        castShadow={!lowGraphics}
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-9}
        shadow-camera-right={9}
        shadow-camera-top={9}
        shadow-camera-bottom={-9}
        shadow-normalBias={0.035}
        shadow-radius={3}
      />
      <group name="board-user-view" quaternion={rotation}>
        <BoardBase
          boardRule={rule}
          center={center}
          shadows={!lowGraphics}
          onRendered={() => {
            if (rendered.current) return;
            rendered.current = true;
            gl.domElement.dataset.sceneReady = "true";
            gl.domElement
              .closest(".canvas-layer")
              ?.setAttribute("data-scene-ready", "true");
          }}
        />
        {!potato && !preview && state && (
          <CashReserves state={state} handle={reserves} />
        )}
        {!preview &&
          state &&
          KEEP_CARDS.map((card) => (
            <HeldCards key={card} state={state} card={card} />
          ))}
        <group ref={lots} name="lots">
          <BoardTiles {...props} />
          <TileFocus {...props} />
          {!preview && spotlight && (
            <group name="spotlight">
              <PickHighlights
                state={state}
                targets={spotlight.tiles}
                picked={NO_TILES}
                tagged
                color={PLAYER_COLORS[spotlight.seat]}
                lowGraphics={lowGraphics}
              />
            </group>
          )}
          {!preview && !spotlight && props.targets && (
            <PickHighlights
              key={props.pickKey}
              state={state}
              targets={props.targets}
              picked={chosen.filter((tile) => props.targets?.includes(tile))}
              color={PLAYER_COLORS[props.pickSeat ?? state?.pending?.seat ?? 0]}
              tagged={selling}
              lowGraphics={lowGraphics}
            />
          )}
          {!preview && !spotlight && !props.targets && props.watch && (
            <PickHighlights
              state={state}
              targets={props.watch.targets}
              picked={props.watch.tile === null ? [] : [props.watch.tile]}
              watched
              color={PLAYER_COLORS[props.watch.seat]}
              lowGraphics={lowGraphics}
            />
          )}
          {props.won && !spotlight && (
            <group name="winning-spaces">
              <PickHighlights
                state={state}
                targets={props.won}
                picked={props.won}
                tagged
                color={PLAYER_COLORS[state?.result?.winner ?? 0]}
                lowGraphics={lowGraphics}
              />
            </group>
          )}
          <Towns
            state={state}
            config={boardConfig}
            preview={preview}
            handle={towns}
          />
          {!potato && <ResortProps boardRule={rule} />}
          <FestivalMarkers state={state} />
          {!preview && <ShieldMarkers state={state} />}
          <ChampionshipMarker
            key={`${state?.championshipHost?.tile}:${state?.championshipHost?.multiplier}`}
            state={state}
            life={life}
            markerRef={champion}
          />
          <Landmarks
            boardRule={rule}
            state={state}
            life={life}
            lowGraphics={lowGraphics}
            potato={potato}
          />
          <mesh
            ref={destination}
            visible={false}
            geometry={destinationOutlines.lot}
            renderOrder={2}
          >
            <meshBasicMaterial color="#e8a321" toneMapped={false} />
          </mesh>
        </group>
        {!potato && center === "town" && (
          <Downtown
            state={state}
            config={boardConfig}
            preview={preview}
            life={life}
            handle={downtown}
          />
        )}
        {!potato && center === "garden" && <GardenTrees />}
        {seated.map((seat, place) => (
          <Pawn
            key={seat}
            seat={seat}
            pawn={props.pawns?.[seat] ?? DEFAULT_PAWNS[seat]}
            own={
              !preview &&
              !props.forRoom &&
              props.seatsHere?.length === 1 &&
              props.seatsHere[0] === seat
            }
            signed={seat !== marked && seat !== chooser}
            namePlace={namePlaceOf(seat)}
            opening={{ place, count: seated.length }}
            solid={starterHidden || isSolid(state, seat, preview)}
            hiding={hidesPrint(
              positionOf(seat),
              places?.get(seat) ?? ALONE,
              yaw,
              pitch,
            )}
            active={seat === playing?.seat}
            groupRef={(group) => {
              pawns.current[seat] = group;
            }}
          />
        ))}
        {/* In the space of the dice, but no part of them. */}
        <group name="dice-trails" rotation={[0, -yaw, 0]}>
          {trails.map((trail) => (
            <primitive key={trail.mesh.id} object={trail.mesh} />
          ))}
        </group>
        <group name="dice" rotation={[0, -yaw, 0]}>
          {DIE_REST.map((position, index) => (
            <Die
              key={position.join(",")}
              position={position}
              geometry={dieGeometry}
              pipMaterial={pipMaterial}
              groupRef={(group) => {
                dice.current[index] = group;
              }}
              materialRef={(material) => {
                diceMaterials.current[index] = material;
              }}
            />
          ))}
          <sprite
            name="dice-total"
            ref={score}
            visible={false}
            position={totalSpot}
            scale={[TOTAL_SIZE, TOTAL_SIZE, 1]}
            renderOrder={5}
          >
            <spriteMaterial depthTest={false} transparent toneMapped={false} />
          </sprite>
        </group>
        <group ref={championFlight} visible={false}>
          <ChampionshipCup multiplier={null} life={life} />
        </group>
        <sprite ref={gain} visible={false} renderOrder={6}>
          <spriteMaterial depthTest={false} transparent toneMapped={false} />
        </sprite>
        <mesh ref={pulse} visible={false} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.42, 0.5, 28]} />
          <meshBasicMaterial
            color="#ffda72"
            transparent
            opacity={0.85}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
        <instancedMesh
          ref={sparks}
          visible={false}
          args={[undefined, undefined, 8]}
          frustumCulled={false}
        >
          <boxGeometry />
          <meshBasicMaterial color="#ffcf59" toneMapped={false} />
        </instancedMesh>
        <group ref={cashFlight} visible={false}>
          <CashBundles
            bundles={cashBundles}
            capacity={CASH_TRANSFER_BUNDLES}
            frustumCulled={false}
          />
        </group>
        <FrameMonitor />
      </group>
    </>
  );
}

function FrameMonitor() {
  const { t } = useLocale();
  const calls = t("appels", "calls");
  const counters = useRef({ frames: 0, started: 0 });
  useFrame(({ clock, gl }) => {
    counters.current.frames += 1;
    const elapsed = clock.elapsedTime - counters.current.started;
    if (elapsed < 0.5) return;
    const target = document.getElementById("frame-monitor");
    if (target)
      target.textContent = `${Math.round(counters.current.frames / elapsed)} FPS · ${gl.info.render.calls} ${calls}`;
    counters.current.frames = 0;
    counters.current.started = clock.elapsedTime;
  });
  return null;
}

// Quotes live on the actual lots, so mouse and keyboard choose the same city.
// The projection uses the scene's fixed camera and framing, including user zoom.
function SaleLabels({
  state,
  saleSelected,
  onSelect,
  saleSeat,
  saleBlocked,
  zoom = 1,
  pan,
  rotation = DEFAULT_BOARD_ROTATION,
  yaw,
  room,
  width,
  height,
}: BoardProps & { width: number; height: number }) {
  const { t } = useLocale();
  const targets = saleTargets(state, saleSeat);
  const hudZoom = useInterfaceZoom();
  const camera = useMemo(() => {
    const value = initializeBoardCamera(new THREE.OrthographicCamera());
    frameBoard(value, width, height, false, zoom, pan, hudZoom, rotation, room);
    return value;
  }, [width, height, zoom, pan, hudZoom, rotation, room]);
  if (!state || !targets.length || !width || !height) return null;
  return (
    <fieldset
      className="sale-labels"
      aria-label={t(
        "Villes à vendre sur le plateau",
        "Cities for sale on the board",
      )}
    >
      {targets.map((tile) => {
        const point = new THREE.Vector3(...saleQuotePoint(tile, yaw))
          .applyQuaternion(rotation)
          .project(camera);
        const amount = money(propertyRefund(state, tile));
        const chosen = saleSelected?.includes(tile) ?? false;
        return (
          <button
            key={tile}
            type="button"
            className="sale-tile-quote"
            data-tile={tile}
            aria-label={t(
              `Choisir ${tileName(tile, state.config)} à vendre · ${amount}`,
              en`Choose ${tileName(tile, state.config)} to sell · ${amount}`,
            )}
            aria-pressed={chosen}
            disabled={saleBlocked}
            style={{
              left: ((point.x + 1) * width) / 2,
              top: ((1 - point.y) * height) / 2,
            }}
            onClick={() => onSelect(tile)}
          >
            <span className="sale-tile-check" aria-hidden="true">
              {chosen && <Icon name="check" />}
            </span>
            <span>+{amount}</span>
          </button>
        );
      })}
    </fieldset>
  );
}

/** What the 3D board draws: "toaster" has none. */
type Quality = Exclude<ClientSettings["graphics"], "toaster">;
/** Pixels drawn per CSS pixel. Between two values, the screen's own is kept. */
const DESKTOP_DPR: Record<Quality, number | [number, number]> = {
  high: [1, 1.5],
  low: 1,
  potato: 0.75,
};
/**
 * A phone packs three pixels where a desktop has one, and shows a board four
 * times smaller: its words need two, for no more pixels than a laptop draws.
 */
const PHONE_DPR: Record<Quality, number | [number, number]> = {
  high: [1, 2.5],
  low: [1, 2],
  potato: 1,
};

export default function BoardScene(props: BoardProps) {
  const graphics = props.graphics ?? "high";
  const lowGraphics = graphics !== "high";
  const { t } = useLocale();
  const { reducedMotion } = useDirector();
  const config = props.state?.config ?? props.config;
  const layer = useRef<HTMLElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [orientation, setOrientation] = useState<BoardOrientation>(
    DEFAULT_BOARD_ORIENTATION,
  );
  const [room, setRoom] = useState<BoardRoom | null>(null);
  const lean = boardLean(size.width, size.height, props.preview ? null : room);
  const pitch = orientation.pitch + lean;
  const rotation = useMemo(
    () => boardViewRotation({ yaw: orientation.yaw, pitch }),
    [orientation.yaw, pitch],
  );
  const hitTest = useRef<BoardHitTest>(() => false);
  const setHitTest = useCallback((test: BoardHitTest) => {
    hitTest.current = test;
  }, []);
  const canStartGesture = useCallback(
    (x: number, y: number) => hitTest.current(x, y),
    [],
  );
  const requestedZoom = clampBoardZoom(props.zoom ?? 1);
  const [zoom, setZoom] = useState(requestedZoom);
  const hudZoom = useInterfaceZoom();
  const framing = useMemo(
    () =>
      frameBoard(
        initializeBoardCamera(new THREE.OrthographicCamera()),
        size.width,
        size.height,
        Boolean(props.preview),
        zoom,
        undefined,
        hudZoom,
        rotation,
        room,
      ),
    [size.width, size.height, props.preview, zoom, hudZoom, rotation, room],
  );
  // On a phone, a view brought closer goes where the pawn goes, then to the space
  // being decided. While a space is to be picked, the player looks around.
  const [departure, setDeparture] = useState<number | null>(null);
  const deciding = props.state?.pending ?? null;
  const followed =
    !room || props.targets || props.saleSeat !== undefined
      ? null
      : (departure ??
        (deciding && "tile" in deciding
          ? deciding.tile
          : (props.state?.players.find(
              ({ seat }) =>
                seat === (deciding?.seat ?? props.state?.activeSeat),
            )?.position ?? null)));
  // biome-ignore lint/correctness/useExhaustiveDependencies: the walk is over once the state shown knows about it.
  useEffect(() => setDeparture(null), [props.state]);
  const follow = useMemo(
    () =>
      followed === null
        ? null
        : { tile: followed, pan: panTo(followed, rotation, framing.bounds) },
    [followed, rotation, framing.bounds],
  );
  const pan = useBoardView({
    layer,
    enabled: Boolean(
      props.interactiveZoom && !props.preview && size.width && size.height,
    ),
    locked: Boolean(props.viewLocked),
    zoom,
    requestedZoom,
    onViewZoom: setZoom,
    reducedMotion,
    onZoom: props.onZoom,
    resetKey: props.viewResetKey,
    limits: framing.limits,
    unitsPerPixel: framing.unitsPerPixel,
    orientation,
    onOrientation: setOrientation,
    canStartGesture,
    phone: room !== null,
    lean,
    middle: framing.middle,
    follow,
  });
  const resolvedProps = {
    ...props,
    zoom,
    pan,
    rotation,
    yaw: orientation.yaw,
    pitch,
    room,
    onDeparture: room ? setDeparture : undefined,
    onBoardHitTest: setHitTest,
    targets: choiceTargets(props),
  };
  useEffect(() => {
    const element = layer.current;
    if (!element) return;
    const observer = new ResizeObserver((entries) => {
      const own = entries.find((entry) => entry.target === element);
      if (own)
        setSize({
          width: own.contentRect.width,
          height: own.contentRect.height,
        });
      const next = readRoom(element);
      setRoom((last) =>
        JSON.stringify(last) === JSON.stringify(next) ? last : next,
      );
    });
    observer.observe(element);
    const piece = element.parentElement?.querySelector(".board-room");
    if (piece) observer.observe(piece);
    return () => observer.disconnect();
  }, []);
  return (
    <section
      ref={layer}
      className="canvas-layer"
      aria-label={t("Plateau de jeu", "Game board")}
      tabIndex={props.interactiveZoom ? 0 : undefined}
      data-board-zoom={zoom}
      data-board-yaw={orientation.yaw}
      data-board-pitch={orientation.pitch}
      data-board-view-locked={Boolean(props.viewLocked)}
      data-board-pan-x={pan.x}
      data-board-pan-y={pan.y}
      data-board-room={
        room
          ? [room.top, room.right, room.bottom, room.left].join(" ")
          : undefined
      }
      data-interactive-zoom={Boolean(
        props.interactiveZoom && !props.preview && !props.viewLocked,
      )}
      data-board-rule={config ? boardRule(config) : "country"}
      data-scene-ready="false"
      data-low-graphics={lowGraphics}
      data-graphics-quality={graphics}
      data-board-center={props.center ?? DEFAULT_BOARD_CENTER}
      data-spotlight={props.spotlight?.tiles.join(" ")}
      data-sale-active={
        !props.preview && saleTargets(props.state, props.saleSeat).length > 0
      }
    >
      <Canvas
        orthographic
        shadows={lowGraphics ? false : { type: THREE.PCFShadowMap }}
        frameloop="demand"
        dpr={room ? PHONE_DPR[graphics] : DESKTOP_DPR[graphics]}
        camera={{ position: [...CAMERA_OFFSET], near: 0.1, far: 100, zoom: 1 }}
        gl={{
          antialias: true,
          alpha: true,
          toneMapping: THREE.NeutralToneMapping,
        }}
        onCreated={({ camera }) => {
          initializeBoardCamera(camera);
          props.onWebGlAvailableChange?.(true);
        }}
      >
        <SceneContent {...resolvedProps} />
      </Canvas>
      {!props.preview && <SaleLabels {...resolvedProps} {...size} />}
    </section>
  );
}
