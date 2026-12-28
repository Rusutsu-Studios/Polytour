import { useThree } from "@react-three/fiber";
import {
  type RefObject,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";
import * as THREE from "three";
import { SEATS } from "../../shared/board/index.js";
import type { PlayerState, PublicState } from "../../shared/engine/index.js";
import { PLAYER_COLORS } from "../ui/board-display.js";
import {
  BOARD_BOTTOM,
  reserveAnchor,
  reserveSpot,
  seatFrame,
} from "./board-layout.js";
import { noteTexture } from "./board-textures.js";
import { PILE, PILE_CAPACITY, pieceShown, pileSize } from "./cash-pile.js";
import { standing } from "./layers.js";
import { barGeometry, bundleGeometry, coinGeometry } from "./models.js";
import { inPaintersOrder } from "./painter.js";
import { SHADES } from "./toon.js";
import { useDisposable } from "./use-disposable.js";

/**
 * The paper of a bundle and the strap around it in one material: only the notes have a
 * picture and take shadows, and only the strap takes its owner's colour.
 */
export function bundleMaterial(map: THREE.Texture) {
  const material = new THREE.MeshToonMaterial({
    gradientMap: SHADES,
    map,
    vertexColors: true,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      "#include <color_vertex>",
      `vColor = vec4(color, 1.0);
      #ifdef USE_INSTANCING_COLOR
        if (uv.x < -0.5) vColor.rgb *= instanceColor;
      #endif`,
    );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <map_fragment>",
        `bool isNote = vMapUv.x > -0.5;
        vec4 note = texture2D(map, vMapUv);
        if (isNote) diffuseColor *= note;`,
      )
      .replace(
        "#include <lights_fragment_begin>",
        THREE.ShaderChunk.lights_fragment_begin.replaceAll(
          "&& receiveShadow",
          "&& receiveShadow && isNote",
        ),
      );
  };
  return material;
}

/** Bundles of notes in their straps. */
export function CashBundles({
  bundles,
  capacity,
  frustumCulled = true,
}: {
  bundles: RefObject<THREE.InstancedMesh | null>;
  capacity: number;
  frustumCulled?: boolean;
}) {
  const texture = useDisposable(noteTexture);
  const { geometry, notes } = useDisposable(() => {
    const bundle = bundleGeometry();
    return { ...bundle, dispose: () => bundle.geometry.dispose() };
  });
  const material = useDisposable(() => bundleMaterial(texture));
  return (
    <instancedMesh
      ref={bundles}
      args={[geometry, material, capacity]}
      frustumCulled={frustumCulled}
      castShadow
      receiveShadow
      // The strap lies flat on the notes: they cast the shadow for both.
      onBeforeShadow={() => geometry.setDrawRange(notes.start, notes.count)}
      onAfterShadow={() => geometry.setDrawRange(0, Number.POSITIVE_INFINITY)}
      renderOrder={standing("notes")}
    />
  );
}

/** Money on its way: the piles go from the drawn state to `next`. */
type CashFlow = { next: PublicState; progress: number };
export type CashReservesHandle = {
  draw: (state: PublicState | null, flow: CashFlow | null) => void;
};

const GOLD_BAR = new THREE.Color("#ffca3a");
const SILVER_BAR = new THREE.Color("#f2f6fa");
/** How far above its place a piece comes down from, or leaves to. */
const DROP = 0.3;

function pieces(player: PlayerState | undefined) {
  return !player || player.bankrupt ? 0 : pileSize(player.cash);
}

/** Every player's money on the table: coins, notes, silver and gold bars. */
export function CashReserves({
  state,
  handle,
}: {
  state: PublicState;
  handle: { current: CashReservesHandle | null };
}) {
  const bundles = useRef<THREE.InstancedMesh>(null);
  const coins = useRef<THREE.InstancedMesh>(null);
  const bars = useRef<THREE.InstancedMesh>(null);
  const transform = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);
  const coin = useDisposable(coinGeometry);
  const bar = useDisposable(barGeometry);
  const { invalidate } = useThree();
  // The Director draws the piles while money flies. A salary is credited to the
  // state shown before its flight starts, and must not redraw them meanwhile.
  const flowing = useRef(false);
  const draw = useCallback(
    (view: PublicState | null, flow: CashFlow | null) => {
      const bundleMesh = bundles.current;
      const coinMesh = coins.current;
      const barMesh = bars.current;
      if (!bundleMesh || !coinMesh || !barMesh) return;
      flowing.current = flow !== null && flow.progress < 1;
      let bundleCount = 0;
      let coinCount = 0;
      let barCount = 0;
      const players = view?.players ?? [];
      const seats = players.map((player) => player.seat);
      for (const player of players) {
        const { seat } = player;
        const before = pieces(player);
        const after = flow
          ? pieces(flow.next.players.find((next) => next.seat === seat))
          : before;
        const { rotation } = reserveAnchor(seat);
        // The board's center lies away from the camera on the front sides only.
        const away = seatFrame(seat).front ? 1 : -1;
        color.set(PLAYER_COLORS[seat]);
        for (let index = 0; index < Math.max(before, after); index++) {
          const shown = pieceShown(index, before, after, flow?.progress ?? 1);
          if (shown === 0) continue;
          const { kind, x, y, z, turn } = PILE[index];
          const metal = kind === "gold" || kind === "silver";
          transform.position.set(
            ...reserveSpot(
              seat,
              seats,
              x,
              z * away,
              BOARD_BOTTOM + y + (1 - shown) * DROP,
            ),
          );
          // The star of a coin stands upright for the default camera.
          transform.rotation.set(
            0,
            (kind === "coin" ? Math.PI / 4 : rotation) + turn,
            0,
          );
          transform.scale.setScalar(shown);
          transform.updateMatrix();
          if (metal) {
            barMesh.setMatrixAt(barCount, transform.matrix);
            barMesh.setColorAt(
              barCount++,
              kind === "gold" ? GOLD_BAR : SILVER_BAR,
            );
          } else if (kind === "coin")
            coinMesh.setMatrixAt(coinCount++, transform.matrix);
          else {
            bundleMesh.setMatrixAt(bundleCount, transform.matrix);
            bundleMesh.setColorAt(bundleCount++, color);
          }
        }
      }
      bundleMesh.count = bundleCount;
      coinMesh.count = coinCount;
      barMesh.count = barCount;
      for (const mesh of [bundleMesh, coinMesh, barMesh]) {
        mesh.visible = mesh.count > 0;
        inPaintersOrder(mesh);
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
      invalidate();
    },
    [transform, color, invalidate],
  );
  useLayoutEffect(() => {
    handle.current = { draw };
    return () => {
      handle.current = null;
    };
  }, [handle, draw]);
  useLayoutEffect(() => {
    if (!flowing.current) draw(state, null);
  }, [state, draw]);
  return (
    <group>
      <CashBundles
        bundles={bundles}
        capacity={PILE_CAPACITY.notes * SEATS.length}
      />
      <instancedMesh
        ref={coins}
        args={[coin, undefined, PILE_CAPACITY.coin * SEATS.length]}
        castShadow
        renderOrder={standing("coins")}
      >
        <meshToonMaterial gradientMap={SHADES} vertexColors />
      </instancedMesh>
      <instancedMesh
        ref={bars}
        args={[
          bar,
          undefined,
          (PILE_CAPACITY.silver + PILE_CAPACITY.gold) * SEATS.length,
        ]}
        castShadow
        renderOrder={standing("bars")}
      >
        <meshToonMaterial gradientMap={SHADES} vertexColors />
      </instancedMesh>
    </group>
  );
}
