import assert from "node:assert/strict";
import { test } from "node:test";
import {
  catalogueProblems,
  readSentences,
  type Sentences,
} from "./languages.ts";

const read = (code: string) => {
  const sentences: Sentences = { found: new Map(), problems: [] };
  readSentences("ui/Play.tsx", code, sentences);
  return sentences;
};

test("reads the English of every way to write a sentence", () => {
  const { found, problems } = read(`
    const NAME = words("Départ", "Start");
    const page = <p title={t("Jouer", "Play")}>
      {translate(\`\${name} joue\`, en\`\${name} plays \${card}\`)}
      {t(...NAME)}{t("Jouer", "Play")}{seat && t("", "")}
    </p>;
  `);
  assert.deepEqual(problems, []);
  assert.deepEqual(
    [...found],
    [
      ["Start", "ui/Play.tsx:2"],
      ["Play", "ui/Play.tsx:3"],
      ["{0} plays {1}", "ui/Play.tsx:4"],
    ],
  );
});

test("refuses an English that the other languages cannot look up", () => {
  for (const hidden of [
    'last ? "Last" : "First"',
    // biome-ignore lint/suspicious/noTemplateCurlyInString: the code under test.
    "`${name} plays`",
    "label",
  ])
    assert.match(
      read(`t("texte", ${hidden})`).problems.join(),
      /^ui\/Play\.tsx:1 hides its English/,
    );
});

test("finds what a language misses or would show wrong", () => {
  const { found } = read(`
    t("", "Play"); t("", " and "); t("", en\`\${a} pays \${b}\`); t("", "Leave");
  `);
  const problems = (catalogue: Record<string, string>) =>
    catalogueProblems("de.ts", catalogue, found);
  const good = {
    Play: "Spielen",
    " and ": " und ",
    "{0} pays {1}": "{1} bekommt Geld von {0}",
    Leave: "Verlassen",
  };
  assert.deepEqual(problems(good), []);
  assert.deepEqual(
    problems({
      Play: "",
      " and ": "und",
      "{0} pays {1}": "{0} zahlt",
      Leave: "Verlassen",
      Quit: "Beenden",
    }),
    [
      'de.ts: no translation of "Play" (ui/Play.tsx:2)',
      'de.ts: other spaces at the start or the end than " and " (ui/Play.tsx:2)',
      'de.ts: the values are not the same ({0} zahlt) as in "{0} pays {1}" (ui/Play.tsx:2)',
      'de.ts: nothing says this any more: "Quit"',
    ],
  );
});
