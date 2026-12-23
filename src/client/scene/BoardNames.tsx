import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  NAME_HEIGHT,
  NAME_LENGTH,
  namePlace,
  paintLogo,
  paintStudio,
  SIDE_NAMES,
} from "./board-branding.js";
import { canvasTexture } from "./board-textures.js";
import { useDisposable } from "./use-disposable.js";

/** Texture pixels per board unit: twice a 1920 px screen, sharp when zoomed. */
const DENSITY = 256;

/** Both names in one texture, the logo above the credit. */
function namesTexture() {
  const width = NAME_LENGTH * DENSITY;
  const height = NAME_HEIGHT * DENSITY;
  return canvasTexture(width, height * 2, (context) => {
    context.translate(width / 2, height / 2);
    paintLogo(context, DENSITY);
    context.translate(0, height);
    paintStudio(context, DENSITY);
  });
}

function namesGeometry() {
  const sides = SIDE_NAMES.map((name, side) => {
    const { position, rotation } = namePlace(side);
    const plane = new THREE.PlaneGeometry(NAME_LENGTH, NAME_HEIGHT);
    const uv = plane.getAttribute("uv");
    const from = name === "logo" ? 0.5 : 0;
    for (let index = 0; index < uv.count; index++)
      uv.setY(index, from + uv.getY(index) / 2);
    return plane.rotateY(rotation).translate(...position);
  });
  const merged = mergeGeometries(sides);
  for (const side of sides) side.dispose();
  if (!merged) throw new Error("The board's names could not be merged.");
  return merged;
}

/** The names around the board's side, in one draw call. */
export default function BoardNames() {
  const geometry = useDisposable(namesGeometry);
  const texture = useDisposable(namesTexture);
  return (
    <mesh name="board-names" geometry={geometry}>
      <meshBasicMaterial map={texture} transparent toneMapped={false} />
    </mesh>
  );
}
