import { expect, test } from "vitest";
import { roundMoney } from "./board-display.js";

test.each([
  [0, "0"],
  [80_000, "80 k"],
  [645_400, "645 k"],
  [999_400, "999 k"],
  // Never "1000 k".
  [999_600, "1 M"],
  [7_430_000, "7,4 M"],
  [12_450_000, "12,5 M"],
  [-260_000, "-260 k"],
])("%i is read at a glance as %s", (value, text) => {
  expect(roundMoney(value).replace("\u00a0", " ").replace(".", ",")).toBe(text);
});
