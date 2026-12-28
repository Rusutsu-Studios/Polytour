// Every sentence of the interface exists in every language, with the same values.
//
// Usage: node tools/ci/check-languages.ts

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  catalogueProblems,
  readSentences,
  type Sentences,
} from "./languages.ts";

const client = "src/client";
const sentences: Sentences = { found: new Map(), problems: [] };
for (const file of readdirSync(client, { recursive: true, encoding: "utf8" })
  .map((file) => file.replaceAll("\\", "/"))
  .filter(
    (file) =>
      /\.tsx?$/.test(file) &&
      !/\.test\.|^languages\//.test(file) &&
      file !== "i18n.ts",
  )
  .sort())
  readSentences(file, readFileSync(join(client, file), "utf8"), sentences);

const problems = [...sentences.problems];
const languages = readdirSync(join(client, "languages")).sort();
for (const file of languages) {
  const { default: catalogue } = (await import(
    new URL(`../../${client}/languages/${file}`, import.meta.url).href
  )) as { default: Record<string, string> };
  problems.push(...catalogueProblems(file, catalogue, sentences.found));
}
for (const problem of problems) console.error(`✗ ${problem}`);
if (problems.length > 0) process.exitCode = 1;
else
  console.log(
    `✓ ${sentences.found.size} sentences, in French, English and ${languages.length} other languages.`,
  );
