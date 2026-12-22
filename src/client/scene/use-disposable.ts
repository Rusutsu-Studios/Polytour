import { useEffect, useMemo } from "react";

/** A GPU resource built once per mount and released with its component. */
export function useDisposable<T extends { dispose: () => void }>(
  make: () => T,
) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: built once per mount.
  const value = useMemo(make, []);
  useEffect(() => () => value.dispose(), [value]);
  return value;
}
