import { ledgeGeometry, ledgePlace } from "./time-ledge.js";
import { useDisposable } from "./use-disposable.js";

/**
 * The ledge on the board's edge that carries the time left. `LedgeClock` writes
 * the digits as page text, so the board never renders for a passing second.
 */
export default function TimeLedge({
  yaw,
  scale,
}: {
  yaw: number;
  scale: number;
}) {
  const geometry = useDisposable(ledgeGeometry);
  const { corner, rotation } = ledgePlace(yaw);
  return (
    <mesh
      name="time-ledge"
      geometry={geometry}
      position={corner}
      rotation={[0, rotation, 0]}
      scale={scale}
      castShadow
    >
      <meshStandardMaterial color="#a597ad" roughness={1} />
    </mesh>
  );
}
