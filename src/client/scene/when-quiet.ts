/**
 * Keeps only the last of several values that come in a row, and hands it on once
 * nothing has come for `ms`.
 */
export function whenQuiet<Value>(ms: number, handOn: (value: Value) => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let last: { value: Value } | null = null;
  const drop = () => {
    clearTimeout(timer);
    last = null;
  };
  /** Without waiting any longer: whoever waits is about to leave. */
  const flush = () => {
    const kept = last;
    drop();
    if (kept) handOn(kept.value);
  };
  return {
    set(value: Value) {
      drop();
      last = { value };
      timer = setTimeout(flush, ms);
    },
    flush,
    /** Another choice has replaced it. */
    drop,
  };
}
