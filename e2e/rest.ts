import { expect, type Locator } from "@playwright/test";

/**
 * Waits until these pieces stand still. Measured while they come in, they say
 * nothing about the place where the player reads them.
 */
export async function expectAtRest(pieces: Locator, timeout?: number) {
  let before = "";
  await expect
    .poll(
      async () => {
        const now = await pieces.evaluateAll((elements) => {
          // An entrance that has not started yet stands still too.
          const waits = elements.some((element) => {
            for (let part: Element | null = element; part; )
              if (
                part
                  .getAnimations()
                  .some(
                    ({ playState, effect }) =>
                      playState === "running" &&
                      Number.isFinite(effect?.getComputedTiming().endTime),
                  )
              )
                return true;
              else part = part.parentElement;
            return false;
          });
          return elements.length === 0 || waits
            ? ""
            : JSON.stringify(
                elements.map((element) => element.getBoundingClientRect()),
              );
        });
        const still = now !== "" && now === before;
        before = now;
        return still;
      },
      { intervals: [100], timeout },
    )
    .toBe(true);
}
