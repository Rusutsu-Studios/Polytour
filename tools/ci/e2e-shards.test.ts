import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { measure, type Report, readTests, split } from "./e2e-shards.ts";

const result = (status: string, seconds: number) => ({
  status,
  duration: seconds * 1000,
});

const report = (): Report => ({
  suites: [
    {
      title: "room.spec.ts",
      specs: [
        {
          title: "opens",
          tests: [
            { projectName: "desktop-ui", results: [result("passed", 4)] },
            { projectName: "production", results: [result("failed", 90)] },
          ],
        },
      ],
      suites: [
        {
          title: "low graphics",
          specs: [
            {
              title: "opens",
              tests: [
                {
                  projectName: "desktop-ui",
                  results: [result("passed", 6.26)],
                },
              ],
            },
          ],
        },
      ],
    },
  ],
});

test("names a test by its project, its file and all its titles", () => {
  assert.deepEqual(
    readTests(report()).map(({ id }) => id),
    [
      "[desktop-ui] › room.spec.ts › opens",
      "[production] › room.spec.ts › opens",
      "[desktop-ui] › room.spec.ts › low graphics › opens",
    ],
  );
});

test("refuses a title a test list would cut in two", () => {
  const broken = report();
  broken.suites[0]?.specs?.push({ title: "menu › opens", tests: [] });
  assert.throws(() => readTests(broken), /cannot hold this title/);
});

test("measures only the tests that passed", () => {
  assert.deepEqual(measure([report()]), {
    "[desktop-ui] › room.spec.ts › low graphics › opens": 6.3,
    "[desktop-ui] › room.spec.ts › opens": 4,
  });
});

const durations = JSON.parse(
  readFileSync(new URL("./e2e-durations.json", import.meta.url), "utf8"),
) as Record<string, number>;

test("runs every test on exactly one machine, whatever is known of it", () => {
  const ids = [
    ...Object.keys(durations),
    "[desktop-ui] › sale-flow.spec.ts › a new one",
    "[desktop-ui] › new.spec.ts › a new one",
  ];
  for (const machines of [1, 6, 16, 20]) {
    const parts = split(ids, durations, machines);
    assert.equal(parts.length, machines);
    assert.deepEqual(parts.flatMap((part) => part.ids).sort(), [...ids].sort());
  }
});

test("gives every machine the same split, in whatever order tests come", () => {
  const ids = Object.keys(durations);
  assert.deepEqual(
    split([...ids].reverse(), durations, 16),
    split(ids, durations, 16),
  );
});

test("gives machines about the same work", () => {
  const seconds = split(Object.keys(durations), durations, 16).map(
    (part) => part.seconds,
  );
  assert.ok(Math.max(...seconds) < Math.min(...seconds) * 1.1);
});

test("counts an unknown test for the average of its file", () => {
  const parts = split(
    ["[a] › x.ts › known", "[a] › x.ts › new", "[a] › y.ts › known"],
    { "[a] › x.ts › known": 10, "[a] › y.ts › known": 40 },
    2,
  );
  assert.deepEqual(
    parts.map((part) => part.seconds),
    [40, 20],
  );
});

test("refuses two tests of the same name, which one list line would mix up", () => {
  assert.throws(() => split(["a", "a"], {}, 2), /same name/);
});
