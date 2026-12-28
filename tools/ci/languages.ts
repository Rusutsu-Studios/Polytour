// Reads the sentences of the interface from the code. French and English are
// written side by side where they are used; every other language has a file in
// src/client/languages, filed under the English sentence. See docs/LANGUAGES.md.

import ts from "typescript";

export type Sentences = {
  /** English sentences, `{0}` standing for a value, and where each first shows. */
  readonly found: Map<string, string>;
  readonly problems: string[];
};

const placeholders = (text: string) =>
  [...new Set(text.match(/\{\d+\}/g))].sort().join(" ");

/** The English of one call, or null when it is not written there. */
function english(node: ts.Expression, source: ts.SourceFile): string | null {
  if (ts.isStringLiteralLike(node)) return node.text;
  if (!ts.isTaggedTemplateExpression(node)) return null;
  if (node.tag.getText(source) !== "en") return null;
  const { template } = node;
  if (ts.isNoSubstitutionTemplateLiteral(template)) return template.text;
  return template.templateSpans.reduce(
    (text, span, index) => `${text}{${index}}${span.literal.text}`,
    template.head.text,
  );
}

/** Adds what one file says. `t`, `translate` and `words` take both languages. */
export function readSentences(
  file: string,
  code: string,
  { found, problems }: Sentences,
) {
  const source = ts.createSourceFile(
    file,
    code,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const visit = (node: ts.Node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      ["t", "translate", "words"].includes(node.expression.text)
    ) {
      const { line } = source.getLineAndCharacterOfPosition(node.getStart());
      const [first, second] = node.arguments;
      const place = `${file}:${line + 1}`;
      // t(...name): the name was read where words() wrote it.
      if (!first || !ts.isSpreadElement(first)) {
        const text = second ? english(second, source) : null;
        if (text === null)
          problems.push(
            `${place} hides its English. Write it there: "text", or en\`text with \${values}\`. A table holds words("fr", "en").`,
          );
        else if (text !== "" && !found.has(text)) found.set(text, place);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
}

/** What a language misses, no longer needs, or would show wrong. */
export function catalogueProblems(
  name: string,
  catalogue: Readonly<Record<string, string>>,
  found: ReadonlyMap<string, string>,
): string[] {
  const edges = (text: string) =>
    [/^\s*/, /\s*$/].map((at) => at.exec(text)?.[0]);
  const problems: string[] = [];
  for (const [text, place] of found) {
    const translated = catalogue[text];
    const say = (problem: string) =>
      problems.push(`${name}: ${problem} ${JSON.stringify(text)} (${place})`);
    if (!translated) say("no translation of");
    else if (placeholders(translated) !== placeholders(text))
      say(`the values are not the same (${translated}) as in`);
    else if (String(edges(translated)) !== String(edges(text)))
      say("other spaces at the start or the end than");
  }
  for (const text of Object.keys(catalogue))
    if (!found.has(text))
      problems.push(
        `${name}: nothing says this any more: ${JSON.stringify(text)}`,
      );
  return problems;
}
