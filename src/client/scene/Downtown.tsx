import { useFrame } from "@react-three/fiber";
import gsap from "gsap";
import { useCallback, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { type BoardRule, getBoard } from "../../shared/board/index.js";
import type { GameConfig, PublicState } from "../../shared/engine/index.js";
import {
  boardRule,
  cityTopLevel,
  getProperty,
} from "../../shared/engine/index.js";
import { PLAYER_COLORS, tileColor } from "../ui/board-display.js";
import { isCrowded, LAWN_TOP, visibleFaces } from "./board-layout.js";
import { mix } from "./board-textures.js";
import { ModelBatch, type ModelBatchHandle } from "./ModelBatch.js";
import {
  basinGeometry,
  boatGeometry,
  carModel,
  carouselGeometry,
  crownGeometry,
  flowersGeometry,
  gondolaGeometry,
  helicopterGeometry,
  horseGeometry,
  jetGeometry,
  rotorGeometry,
  TOWN_LEVELS,
  TOWN_MODELS,
  type TownModel,
  townModels,
  wheelGeometry,
  wheelLegsGeometry,
} from "./models.js";
import { SHADES } from "./toon.js";
import {
  CAROUSEL,
  FERRIS_WHEEL,
  FERRIS_WHEEL_RADIUS,
  FOUNTAINS,
  HELIPAD,
  PLOT_DEPTH,
  POND,
  TOWN_SCALE,
  TOWN_TREES,
  type TownPlot,
  type TownTree,
  townCircuit,
  townPlots,
} from "./town-layout.js";
import { useDisposable } from "./use-disposable.js";

// The living town in the middle of the board. Its plots mirror the board:
// each city or resort has one, empty and wooded until someone buys it, then
// built to the same level as the lot, under the owner's color. Construction
// is played by the Director like the lot's own buildings. Cars, the big
// wheel, the carousel, a sailing boat, a helicopter and the fountains only
// add ambient life during a match; lobby previews and reduced motion keep
// them still.

export type TownGrowth = { tile: number; progress: number };
export type DowntownHandle = {
  draw: (state: PublicState | null, growth: TownGrowth | null) => void;
};

/** Height of the big wheel's axle above the lawn. */
const WHEEL_HUB = FERRIS_WHEEL.height - FERRIS_WHEEL_RADIUS - 0.06;
const CAR_SPEED = 0.42;
const CAR_COLORS = [
  "#fffaf0",
  "#ffcb55",
  "#8fd8c8",
  "#f6a97a",
  "#c9d3da",
  "#f3e27a",
  "#a8d4f0",
] as const;
const CABIN_COLORS = [
  "#ff8f7a",
  "#ffd166",
  "#7fd1ae",
  "#82c4f2",
  "#c7a6ee",
  "#ffb26b",
  "#9fe08a",
  "#f59fc1",
] as const;
const TREE_GREENS = ["#5fa84b", "#73b84f", "#4f9a4d", "#86c45a"] as const;
/** Every roof of the town at a crowded table. */
const QUIET_ROOF = "#c9b8a4";
const growthEase = gsap.parseEase("back.out(2.2)");

const TREES = 96;

function owned(
  view: PublicState | null,
  plot: TownPlot,
  preview: boolean,
  rule: BoardRule,
  maxLevel: number,
) {
  const property = view ? getProperty(view, plot.tile) : null;
  if (property?.owner != null)
    return {
      level: property.level,
      // Eight colours belong to the lots; the town behind the dice stays calm.
      color: isCrowded(view?.players.length ?? 0)
        ? QUIET_ROOF
        : PLAYER_COLORS[property.owner],
    };
  // The lobby echoes the preview lots: a busy town in the board's colors.
  if (preview && getBoard(rule)[plot.tile].kind === "city")
    return {
      level: 1 + (plot.tile % maxLevel),
      color: tileColor(plot.tile, { boardRule: rule }),
    };
  return null;
}

function TownBuildings({
  state,
  config,
  preview,
  handle,
}: {
  state: PublicState | null;
  config?: GameConfig;
  preview: boolean;
  handle: { current: DowntownHandle | null };
}) {
  const boardConfig = state?.config ?? config;
  const rule = boardConfig ? boardRule(boardConfig) : "country";
  const maxLevel = boardConfig ? cityTopLevel(boardConfig) : 4;
  const plots = townPlots(rule);
  const board = getBoard(rule);
  const batch = useRef<ModelBatchHandle<TownModel> | null>(null);
  const trunks = useRef<THREE.InstancedMesh>(null);
  const crowns = useRef<THREE.InstancedMesh>(null);
  const crane = useRef<THREE.Group>(null);
  const jib = useRef<THREE.Group>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);
  const crownShape = useDisposable(crownGeometry);
  const flowers = useDisposable(flowersGeometry);
  const facades = useMemo(
    () =>
      new Map(
        plots.map((plot) => [
          plot.tile,
          mix(tileColor(plot.tile, { boardRule: rule }), "#fffaf0", 0.78),
        ]),
      ),
    [plots, rule],
  );
  const draw = useCallback(
    (view: PublicState | null, growth: TownGrowth | null) => {
      const models = batch.current;
      const trunk = trunks.current;
      const crown = crowns.current;
      if (!models || !trunk || !crown) return;
      models.begin();
      let treeCount = 0;
      const plantTree = (tree: TownTree, index: number) => {
        const radius = Math.min(0.11, tree.height * 0.36);
        const [x, z] = tree.position;
        dummy.rotation.set(0, index, 0);
        dummy.position.set(x, LAWN_TOP + (tree.height - radius * 1.5) / 2, z);
        dummy.scale.set(0.028, tree.height - radius * 1.5, 0.028);
        dummy.updateMatrix();
        trunk.setMatrixAt(treeCount, dummy.matrix);
        dummy.position.set(x, LAWN_TOP + tree.height - radius * 1.15, z);
        dummy.scale.set(radius, radius * 1.15, radius);
        dummy.updateMatrix();
        crown.setMatrixAt(treeCount, dummy.matrix);
        crown.setColorAt(
          treeCount,
          color.set(TREE_GREENS[index % TREE_GREENS.length]),
        );
        treeCount += 1;
      };
      for (const [index, tree] of TOWN_TREES.entries()) plantTree(tree, index);
      let craneAt: TownPlot | null = null;
      for (const plot of plots) {
        // An unsold plot stays an empty outline; only purchases build here.
        const building = owned(view, plot, preview, rule, maxLevel);
        if (!building) continue;
        const growing = growth?.tile === plot.tile ? growth.progress : null;
        let rise = 1;
        let spread = 1;
        if (growing !== null) {
          // The town answers just after the lot: a short delay, then the
          // building pops out of its plot with the lot's own overshoot.
          const progress = THREE.MathUtils.clamp((growing - 0.12) / 0.7, 0, 1);
          rise = Math.max(0.02, growthEase(progress));
          spread = 0.75 + 0.25 * Math.min(1, progress * 1.6);
          if (board[plot.tile].kind === "city") craneAt = plot;
        }
        const resort = board[plot.tile].kind === "resort";
        const [, faceZ] = visibleFaces(plot.tile);
        const [x, z] = plot.position;
        dummy.position.set(x, LAWN_TOP, z);
        // Front doors and balconies turn toward the camera.
        dummy.rotation.set(0, plot.rotation + (faceZ > 0 ? 0 : Math.PI), 0);
        dummy.scale.set(spread, rise, spread);
        dummy.updateMatrix();
        models.place(
          resort ? "pool" : TOWN_LEVELS[building.level],
          dummy.matrix,
          building.color,
          resort ? undefined : facades.get(plot.tile),
        );
      }
      models.commit();
      trunk.count = crown.count = treeCount;
      for (const mesh of [trunk, crown]) {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
      // A crane works beside a city while it is being built, on the side of
      // the plot that faces the camera so it never stands behind the town.
      const rig = crane.current;
      if (rig) {
        rig.visible = craneAt !== null && growth !== null;
        if (craneAt && growth) {
          const [faceX, faceZ] = visibleFaces(craneAt.tile);
          const lx = -faceX * 0.13;
          const lz = faceZ * (PLOT_DEPTH / 2 + 0.07);
          const cos = Math.cos(craneAt.rotation);
          const sin = Math.sin(craneAt.rotation);
          rig.position.set(
            craneAt.position[0] + lx * cos + lz * sin,
            LAWN_TOP,
            craneAt.position[1] - lx * sin + lz * cos,
          );
          rig.scale.set(1, Math.min(1, growth.progress * 5), 1);
          if (jib.current)
            jib.current.rotation.y =
              craneAt.rotation + Math.PI / 2 + growth.progress * Math.PI * 0.8;
        }
      }
    },
    [preview, dummy, color, facades, plots, board, rule, maxLevel],
  );
  useEffect(() => {
    handle.current = { draw };
    return () => {
      handle.current = null;
    };
  }, [handle, draw]);
  useEffect(() => draw(state, null), [state, draw]);
  return (
    <>
      <ModelBatch make={townModels} capacity={TOWN_MODELS} handle={batch} />
      <instancedMesh ref={trunks} args={[undefined, undefined, TREES]}>
        <cylinderGeometry args={[0.5, 0.7, 1, 5]} />
        <meshToonMaterial gradientMap={SHADES} color="#9a6a3e" />
      </instancedMesh>
      <instancedMesh
        ref={crowns}
        args={[crownShape, undefined, TREES]}
        castShadow
      >
        <meshToonMaterial gradientMap={SHADES} vertexColors />
      </instancedMesh>
      <mesh geometry={flowers} position={[0, LAWN_TOP, 0]}>
        <meshToonMaterial gradientMap={SHADES} vertexColors />
      </mesh>
      <group ref={crane} visible={false}>
        <mesh position={[0, 0.42, 0]} castShadow>
          <boxGeometry args={[0.035, 0.84, 0.035]} />
          <meshToonMaterial gradientMap={SHADES} color="#f2b632" />
        </mesh>
        <group ref={jib} position={[0, 0.84, 0]}>
          <mesh position={[0.17, 0, 0]} castShadow>
            <boxGeometry args={[0.46, 0.028, 0.028]} />
            <meshToonMaterial gradientMap={SHADES} color="#f2b632" />
          </mesh>
          <mesh position={[-0.09, -0.02, 0]}>
            <boxGeometry args={[0.07, 0.05, 0.05]} />
            <meshToonMaterial gradientMap={SHADES} color="#5c6b74" />
          </mesh>
          <mesh position={[0.3, -0.16, 0]}>
            <boxGeometry args={[0.006, 0.3, 0.006]} />
            <meshBasicMaterial color="#3f4b52" />
          </mesh>
        </group>
      </group>
    </>
  );
}

/** Pre-computed circuit as a flat array for allocation-free lookups. */
function circuitBuffer() {
  const points = townCircuit();
  const buffer = new Float32Array(points.length * 2);
  for (const [index, [x, z]] of points.entries()) {
    buffer[index * 2] = x;
    buffer[index * 2 + 1] = z;
  }
  return buffer;
}

function AmbientLife({ animated }: { animated: boolean }) {
  const circuit = useMemo(circuitBuffer, []);
  const bodies = useRef<THREE.InstancedMesh>(null);
  const cabins = useRef<THREE.InstancedMesh>(null);
  const wheel = useRef<THREE.Group>(null);
  const gondolas = useRef<THREE.InstancedMesh>(null);
  const carousel = useRef<THREE.Group>(null);
  const horses = useRef<THREE.InstancedMesh>(null);
  const boat = useRef<THREE.Group>(null);
  const helicopter = useRef<THREE.Group>(null);
  const rotor = useRef<THREE.Group>(null);
  const jets = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const car = useMemo(carModel, []);
  useEffect(
    () => () => {
      car.body.dispose();
      car.trim.dispose();
    },
    [car],
  );
  const legs = useDisposable(() => wheelLegsGeometry(WHEEL_HUB));
  const rim = useDisposable(() => wheelGeometry(FERRIS_WHEEL_RADIUS));
  const gondolaShape = useDisposable(gondolaGeometry);
  const stage = useDisposable(carouselGeometry);
  const horseShape = useDisposable(horseGeometry);
  const sailboat = useDisposable(boatGeometry);
  const chopper = useDisposable(helicopterGeometry);
  const blades = useDisposable(rotorGeometry);
  const basin = useDisposable(basinGeometry);
  const jetShape = useDisposable(jetGeometry);

  useEffect(() => {
    const body = bodies.current;
    const gondola = gondolas.current;
    const color = new THREE.Color();
    if (body)
      for (let car = 0; car < CAR_COLORS.length; car++)
        body.setColorAt(car, color.set(CAR_COLORS[car]));
    if (gondola)
      for (let cabin = 0; cabin < CABIN_COLORS.length; cabin++)
        gondola.setColorAt(cabin, color.set(CABIN_COLORS[cabin]));
    for (const mesh of [body, gondola])
      if (mesh?.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, []);

  useFrame(({ clock }) => {
    // Reduced motion freezes the town at a tidy moment.
    const time = animated ? clock.elapsedTime : 0;
    const body = bodies.current;
    const cabin = cabins.current;
    if (body && cabin) {
      const samples = circuit.length / 2;
      for (let car = 0; car < CAR_COLORS.length; car++) {
        const travel =
          (time * CAR_SPEED) / 0.02 + (car * samples) / CAR_COLORS.length;
        const index = Math.floor(travel) % samples;
        const fraction = travel - Math.floor(travel);
        const next = (index + 1) % samples;
        const ahead = (index + 5) % samples;
        const behind = (index - 5 + samples) % samples;
        const x =
          circuit[index * 2] +
          (circuit[next * 2] - circuit[index * 2]) * fraction;
        const z =
          circuit[index * 2 + 1] +
          (circuit[next * 2 + 1] - circuit[index * 2 + 1]) * fraction;
        const heading = Math.atan2(
          -(circuit[ahead * 2 + 1] - circuit[behind * 2 + 1]),
          circuit[ahead * 2] - circuit[behind * 2],
        );
        dummy.rotation.set(0, heading, 0);
        dummy.position.set(x, LAWN_TOP, z);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        body.setMatrixAt(car, dummy.matrix);
        cabin.setMatrixAt(car, dummy.matrix);
      }
      body.instanceMatrix.needsUpdate = true;
      cabin.instanceMatrix.needsUpdate = true;
    }
    // One turn of the big wheel every 40 s; its gondolas hang upright.
    const turn = (time / 40) * Math.PI * 2;
    if (wheel.current) wheel.current.rotation.z = turn;
    const gondola = gondolas.current;
    if (gondola) {
      for (let seat = 0; seat < CABIN_COLORS.length; seat++) {
        const angle = turn + (seat * Math.PI * 2) / CABIN_COLORS.length;
        dummy.rotation.set(0, 0, 0);
        dummy.position.set(
          Math.cos(angle) * FERRIS_WHEEL_RADIUS,
          WHEEL_HUB + Math.sin(angle) * FERRIS_WHEEL_RADIUS - 0.035,
          0,
        );
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        gondola.setMatrixAt(seat, dummy.matrix);
      }
      gondola.instanceMatrix.needsUpdate = true;
    }
    if (carousel.current) carousel.current.rotation.y = -time * 0.8;
    const horse = horses.current;
    if (horse) {
      for (let index = 0; index < 6; index++) {
        const angle = (index * Math.PI) / 3;
        dummy.rotation.set(0, -angle, 0);
        dummy.position.set(
          Math.cos(angle) * 0.14,
          0.15 + Math.sin(time * 3 + index * 2) * 0.03,
          Math.sin(angle) * 0.14,
        );
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        horse.setMatrixAt(index, dummy.matrix);
      }
      horse.instanceMatrix.needsUpdate = true;
    }
    if (boat.current) {
      const sail = time * 0.25;
      boat.current.position.set(
        POND.position[0] + Math.cos(sail) * 0.13,
        LAWN_TOP + 0.012 + Math.sin(time * 2.1) * 0.006,
        POND.position[1] + Math.sin(sail) * 0.13,
      );
      boat.current.rotation.set(
        Math.sin(time * 1.7) * 0.06,
        -sail - Math.PI / 2,
        0,
      );
    }
    // The helicopter idles on its pad, then lifts off for a short hop.
    if (helicopter.current) {
      const cycle = time % 18;
      const flight = cycle > 12 ? Math.sin(((cycle - 12) / 6) * Math.PI) : 0;
      helicopter.current.position.y = LAWN_TOP + 0.02 + flight * 0.32;
      helicopter.current.rotation.y = -Math.PI / 4 + flight * 0.9;
    }
    if (rotor.current) rotor.current.rotation.y = time * 18;
    const jet = jets.current;
    if (jet) {
      for (let index = 0; index < FOUNTAINS.length; index++) {
        const fountain = FOUNTAINS[index];
        const pulse = 0.75 + Math.sin(time * 2.6 + index * 1.7) * 0.25;
        dummy.rotation.set(0, 0, 0);
        dummy.position.set(
          fountain.position[0],
          LAWN_TOP + 0.05,
          fountain.position[1],
        );
        dummy.scale.set(1, pulse, 1);
        dummy.updateMatrix();
        jet.setMatrixAt(index, dummy.matrix);
      }
      jet.instanceMatrix.needsUpdate = true;
    }
  });

  const fountainBasins = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const basins = fountainBasins.current;
    if (!basins) return;
    const object = new THREE.Object3D();
    for (const [index, fountain] of FOUNTAINS.entries()) {
      object.position.set(fountain.position[0], LAWN_TOP, fountain.position[1]);
      object.updateMatrix();
      basins.setMatrixAt(index, object.matrix);
    }
    basins.instanceMatrix.needsUpdate = true;
    basins.computeBoundingSphere();
  }, []);

  return (
    <>
      <instancedMesh
        ref={bodies}
        args={[car.trim, undefined, CAR_COLORS.length]}
        frustumCulled={false}
        castShadow
      >
        <meshToonMaterial gradientMap={SHADES} vertexColors />
      </instancedMesh>
      <instancedMesh
        ref={cabins}
        args={[car.body, undefined, CAR_COLORS.length]}
        frustumCulled={false}
      >
        <meshToonMaterial gradientMap={SHADES} vertexColors />
      </instancedMesh>
      {/* The big wheel turns square to the camera. */}
      <group
        position={[
          FERRIS_WHEEL.position[0],
          LAWN_TOP,
          FERRIS_WHEEL.position[1],
        ]}
        rotation={[0, Math.PI / 4, 0]}
      >
        <mesh geometry={legs} castShadow>
          <meshToonMaterial gradientMap={SHADES} vertexColors />
        </mesh>
        <group ref={wheel} position={[0, WHEEL_HUB, 0]}>
          <mesh geometry={rim} castShadow>
            <meshToonMaterial gradientMap={SHADES} vertexColors />
          </mesh>
        </group>
        <instancedMesh
          ref={gondolas}
          args={[gondolaShape, undefined, CABIN_COLORS.length]}
          frustumCulled={false}
          castShadow
        >
          <meshToonMaterial gradientMap={SHADES} vertexColors />
        </instancedMesh>
      </group>
      {/* A carousel with bobbing horses under a striped canopy. */}
      <group
        ref={carousel}
        position={[CAROUSEL.position[0], LAWN_TOP, CAROUSEL.position[1]]}
      >
        <mesh geometry={stage} castShadow receiveShadow>
          <meshToonMaterial gradientMap={SHADES} vertexColors />
        </mesh>
        <instancedMesh
          ref={horses}
          args={[horseShape, undefined, 6]}
          frustumCulled={false}
          castShadow
        >
          <meshToonMaterial gradientMap={SHADES} vertexColors />
        </instancedMesh>
      </group>
      {/* A little sailing boat on the pond. */}
      <group ref={boat}>
        <mesh geometry={sailboat} castShadow>
          <meshToonMaterial gradientMap={SHADES} vertexColors />
        </mesh>
      </group>
      {/* A helicopter on its pad near the world tour. */}
      <group
        ref={helicopter}
        position={[HELIPAD.position[0], LAWN_TOP, HELIPAD.position[1]]}
      >
        <mesh geometry={chopper} castShadow>
          <meshToonMaterial gradientMap={SHADES} vertexColors />
        </mesh>
        <group ref={rotor} position={[0, 0.147, 0]}>
          <mesh geometry={blades}>
            <meshToonMaterial gradientMap={SHADES} vertexColors />
          </mesh>
        </group>
      </group>
      <instancedMesh
        ref={fountainBasins}
        args={[basin, undefined, FOUNTAINS.length]}
        receiveShadow
      >
        <meshToonMaterial gradientMap={SHADES} vertexColors />
      </instancedMesh>
      <instancedMesh
        ref={jets}
        args={[jetShape, undefined, FOUNTAINS.length]}
        frustumCulled={false}
      >
        <meshToonMaterial
          gradientMap={SHADES}
          color="#d3f4fc"
          transparent
          opacity={0.8}
          side={THREE.DoubleSide}
        />
      </instancedMesh>
    </>
  );
}

export function Downtown({
  state,
  config,
  preview = false,
  animated,
  handle,
}: {
  state: PublicState | null;
  config?: GameConfig;
  preview?: boolean;
  /** Ambient life plays; see `useAmbientMotion`, which keeps frames coming. */
  animated: boolean;
  handle: { current: DowntownHandle | null };
}) {
  return (
    // The town grows from the lawn it stands on.
    <group position={[0, LAWN_TOP * (1 - TOWN_SCALE), 0]} scale={TOWN_SCALE}>
      <TownBuildings
        state={state}
        config={config}
        preview={preview}
        handle={handle}
      />
      <AmbientLife animated={animated} />
    </group>
  );
}
