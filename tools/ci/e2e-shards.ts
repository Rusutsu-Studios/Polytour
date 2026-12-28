// Splits the browser tests across CI machines by how long each one takes.
// Playwright's own --shard counts tests, and the slow ones sit in the same few
// files: one machine then works twice as long as another.
//
// Usage: node tools/ci/e2e-shards.ts --shard 3/16 --out <file>
//          writes the tests of one machine for `playwright test --test-list <file>`
//        node tools/ci/e2e-shards.ts --update <folder>
//          rewrites e2e-durations.json from the `e2e-timings-*` files of a CI run
//
// Every machine computes the same split from the same commit, so each test runs
// on exactly one of them. A test without a known duration still runs: it counts
// for the average of its file until the next --update.

import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** How `playwright test --test-list` writes a test: [project] › file › titles. */
const SEPARATOR = " › ";
const DURATIONS = new URL("./e2e-durations.json", import.meta.url);

/** Seconds by test. */
export type Durations = Record<string, number>;

type Suite = {
  title: string;
  specs?: {
    title: string;
    tests: {
      projectName: string;
      results: { status: string; duration: number }[];
    }[];
  }[];
  suites?: Suite[];
};
/** The parts of Playwright's JSON report read here. */
export type Report = { suites: Suite[]; errors?: { message?: string }[] };

type Listed = { id: string; results: { status: string; duration: number }[] };

/** Every test of a report, named the way a test list names it. */
export function readTests(report: Report): Listed[] {
  const tests: Listed[] = [];
  const visit = (suite: Suite, above: string[]) => {
    const path = [...above, suite.title];
    for (const spec of suite.specs ?? []) {
      const names = [...path, spec.title];
      for (const name of names)
        if (/[›\n]/.test(name) || name !== name.trim())
          throw new Error(
            `A test list cannot hold this title: ${JSON.stringify(name)}`,
          );
      for (const { projectName, results } of spec.tests)
        tests.push({
          id: [`[${projectName}]`, ...names].join(SEPARATOR),
          results,
        });
    }
    for (const inner of suite.suites ?? []) visit(inner, path);
  };
  for (const suite of report.suites) visit(suite, []);
  return tests;
}

const mean = (values: number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;
const fileOf = (id: string) => id.split(SEPARATOR, 2).join(SEPARATOR);

/**
 * Gives the longest test left to the machine with the least to do. Ties are
 * settled by name, never by the order or the locale of the machine.
 */
export function split(
  ids: string[],
  durations: Durations,
  machines: number,
): { ids: string[]; seconds: number }[] {
  if (new Set(ids).size !== ids.length)
    throw new Error("Two browser tests have the same name.");
  const known = new Map<string, number[]>();
  for (const id of ids) {
    const seconds = durations[id];
    if (seconds === undefined) continue;
    const file = known.get(fileOf(id));
    if (file) file.push(seconds);
    else known.set(fileOf(id), [seconds]);
  }
  const average = known.size > 0 ? mean([...known.values()].flat()) : 1;
  const tests = ids
    .map((id) => {
      const file = known.get(fileOf(id));
      return { id, seconds: durations[id] ?? (file ? mean(file) : average) };
    })
    .sort((a, b) => b.seconds - a.seconds || (a.id < b.id ? -1 : 1));

  const parts = Array.from({ length: machines }, () => ({
    ids: [] as string[],
    seconds: 0,
  }));
  for (const { id, seconds } of tests) {
    const next = parts.reduce((least, part) =>
      part.seconds < least.seconds ? part : least,
    );
    next.ids.push(id);
    next.seconds += seconds;
  }
  return parts;
}

/** The measured seconds of every test that passed; one that failed says nothing. */
export function measure(reports: Report[]): Durations {
  const seconds = new Map<string, number[]>();
  for (const { id, results } of reports.flatMap(readTests))
    for (const { status, duration } of results)
      if (status === "passed")
        seconds.set(id, [...(seconds.get(id) ?? []), duration / 1000]);
  return Object.fromEntries(
    [...seconds]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([id, values]) => [id, Math.round(mean(values) * 10) / 10]),
  );
}

function listTests(...options: string[]): string[] {
  const output = execFileSync(
    "pnpm",
    [
      "exec",
      "playwright",
      "test",
      "--list",
      "--reporter=json",
      "--grep-invert=@live",
      ...options,
    ],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  return readTests(JSON.parse(output) as Report).map(({ id }) => id);
}

function main(args: string[]) {
  const option = (name: string) => {
    const at = args.indexOf(name);
    return at < 0 ? undefined : args[at + 1];
  };

  const folder = option("--update");
  if (folder) {
    const reports = readdirSync(folder, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".json"))
      .map((file) => JSON.parse(readFileSync(join(folder, file), "utf8")));
    const measured = measure(reports as Report[]);
    // Tests that are gone leave the file; those a machine did not finish stay.
    const before = JSON.parse(readFileSync(DURATIONS, "utf8")) as Durations;
    const kept = listTests()
      .sort((a, b) => (a < b ? -1 : 1))
      .flatMap((id) => {
        const seconds = measured[id] ?? before[id];
        return seconds === undefined ? [] : [[id, seconds] as const];
      });
    writeFileSync(
      DURATIONS,
      `${JSON.stringify(Object.fromEntries(kept), null, 2)}\n`,
    );
    console.log(`${kept.length} durations written.`);
    return;
  }

  const [index, machines] = (option("--shard") ?? "").split("/").map(Number);
  const out = option("--out");
  if (!out || !index || !machines || index > machines)
    throw new Error("Usage: e2e-shards.ts --shard <n>/<total> --out <file>");
  const durations = JSON.parse(readFileSync(DURATIONS, "utf8")) as Durations;
  const parts = split(listTests(), durations, machines);
  const part = parts[index - 1];
  if (!part || part.ids.length === 0)
    throw new Error(`Machine ${index} of ${machines} has no test to run.`);
  writeFileSync(out, `${part.ids.join("\n")}\n`);

  // A test list ignores what it does not recognize: make sure it says it all.
  const found = new Set(listTests("--test-list", out));
  const lost = part.ids.filter((id) => !found.has(id));
  if (lost.length > 0 || found.size !== part.ids.length)
    throw new Error(
      `Playwright reads ${found.size} tests in a list of ${part.ids.length}: ${lost.join(", ")}`,
    );
  console.log(
    `Machine ${index} of ${machines}: ${part.ids.length} tests, about ${Math.round(part.seconds)} s.`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  main(process.argv.slice(2));
