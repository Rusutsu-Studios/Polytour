import { BatchedMesh, InstancedMesh, Matrix4, type Object3D } from "three";
import { BOARD_SIZE } from "../../shared/board/index.js";
import {
  LOT_FLOOR,
  LOT_TOP,
  tileCenter,
  tileRotation,
  tileSize,
} from "./board-layout.js";

/** How far a space goes down under a pawn: its print stays over the floor. */
export const KEY_DEPTH = (LOT_TOP - LOT_FLOOR) * 0.65;
/** How many steps of the pawn a space takes to come back up. */
export const KEY_RISE_STEPS = 2;

/** The space under a point of the board, or null in the middle and outside. */
export function lotAt(x: number, z: number): number | null {
  for (let tile = 0; tile < BOARD_SIZE; tile++) {
    const [centerX, centerZ] = tileCenter(tile);
    const [along, depth] = tileSize(tile);
    const turned = Math.abs(Math.sin(tileRotation(tile))) > 0.5;
    if (
      Math.abs(x - centerX) <= (turned ? depth : along) / 2 &&
      Math.abs(z - centerZ) <= (turned ? along : depth) / 2
    )
      return tile;
  }
  return null;
}

export type LotKeys = {
  /** Puts a space, with all it carries, this far from its place. */
  move: (tile: number, offset: number) => void;
  /**
   * Puts what is down where it was: the board redraws its spaces and buildings
   * in their place whenever the match changes, even in the middle of a walk.
   */
  hold: () => void;
  /** Puts back every space. */
  release: () => void;
};

const matrix = new Matrix4();

/**
 * The spaces of the board as piano keys. Whatever stands on a space moves with
 * it: the slab and its print, the houses, the Hotel, a garland, a landmark, the
 * pawns that wait there. Each piece is found by where it stands, once, so a walk moves
 * them without looking for them again.
 *
 * `board` holds those pieces in its own frame. One that is drawn at the origin
 * tells its space in `userData.lot`.
 */
export function lotKeys(
  board: Object3D,
  pawns: readonly Object3D[] = [],
): LotKeys {
  const movers: ((offset: number) => void)[][] = Array.from(
    { length: BOARD_SIZE },
    () => [],
  );
  const carry = (piece: Object3D, tile: number | null) => {
    if (tile === null) return;
    const rest = piece.position.y;
    movers[tile].push((offset) => {
      piece.position.y = rest + offset;
    });
  };
  const search = (piece: Object3D) => {
    if (typeof piece.userData.lot === "number")
      return carry(piece, piece.userData.lot);
    const { x, z } = piece.position;
    if (x !== 0 || z !== 0) return carry(piece, lotAt(x, z));
    if (piece instanceof InstancedMesh) {
      const matrices = piece.instanceMatrix;
      for (let index = 0; index < piece.count; index++) {
        const height = index * 16 + 13;
        const tile = lotAt(
          matrices.array[height - 1],
          matrices.array[height + 1],
        );
        if (tile === null) continue;
        const rest = matrices.array[height];
        movers[tile].push((offset) => {
          matrices.array[height] = rest + offset;
          matrices.needsUpdate = true;
        });
      }
    }
    if (piece instanceof BatchedMesh)
      for (let index = 0; index < piece.instanceCount; index++) {
        const { elements } = piece.getMatrixAt(index, matrix);
        const tile = lotAt(elements[12], elements[14]);
        if (tile === null) continue;
        const rest = elements[13];
        movers[tile].push((offset) => {
          piece.getMatrixAt(index, matrix).elements[13] = rest + offset;
          piece.setMatrixAt(index, matrix);
        });
      }
    for (const child of piece.children) search(child);
  };
  search(board);
  for (const pawn of pawns)
    carry(pawn, lotAt(pawn.position.x, pawn.position.z));
  const offsets = new Float32Array(BOARD_SIZE);
  const move = (tile: number, offset: number) => {
    offsets[tile] = offset;
    for (const mover of movers[tile]) mover(offset);
  };
  return {
    move,
    hold: () => {
      for (let tile = 0; tile < BOARD_SIZE; tile++)
        if (offsets[tile] !== 0)
          for (const mover of movers[tile]) mover(offsets[tile]);
    },
    release: () => {
      for (let tile = 0; tile < BOARD_SIZE; tile++)
        if (offsets[tile] !== 0) move(tile, 0);
    },
  };
}
