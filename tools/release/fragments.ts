import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import {
  type Bump,
  CHANGELOG,
  compareVersions,
  FRENCH_CHANGELOG,
  hasNotes,
  nextVersion,
  parseVersion,
  publishRelease,
  readRelease,
  validateRelease,
} from "./release.ts";

export const FRAGMENT_DIR = "changelog.d";
const CATEGORIES = ["Added", "Changed", "Fixed"] as const;
const BUMPS: readonly Bump[] = ["patch", "minor", "major"];
const BUMP_MARKER = /^<!--\s*bump:\s*(patch|minor|major)\s*-->\s*$/m;
const FRENCH_MARKER = /^<!--\s*fr\s*-->[^\S\n]*$/m;
/**
 * The notes got their French half while English fragments were still waiting for
 * the 0.9.0 release: until it is out, a missing half is only reported. A release
 * always needs both.
 */
const FRENCH_REQUIRED_FROM = "0.9.0";

type Category = (typeof CATEGORIES)[number];
type Notes = Record<Category, string[]>;
export type Fragment = {
  name: string;
  bump: Bump;
  internal: boolean;
  notes: Notes;
  /** The same notes in French; internal fragments may leave them out. */
  french: Notes | null;
};

/**
 * A fragment is a small Markdown file: `### Added|Changed|Fixed` headings with
 * bullet notes, and an optional `<!-- bump: minor -->` line (default patch).
 * After a `<!-- fr -->` line come the same headings and notes in French.
 */
export function parseFragment(name: string, text: string): Fragment {
  const normalized = text.replace(/\r\n/g, "\n");
  const marker = BUMP_MARKER.exec(normalized);
  const [english, french, extra] = normalized
    .replace(BUMP_MARKER, "")
    .split(FRENCH_MARKER);
  if (extra !== undefined) {
    throw new Error(
      `${FRAGMENT_DIR}/${name} has more than one <!-- fr --> line: write all the English notes, that line once, then all the French notes.`,
    );
  }
  const fragment: Fragment = {
    name,
    bump: (marker?.[1] ?? "patch") as Bump,
    internal: /^<!--\s*internal\s*-->\s*$/m.test(normalized),
    notes: parseNotes(name, english),
    french: french === undefined ? null : parseNotes(name, french, "French "),
  };
  for (const category of CATEGORIES) {
    const wanted = fragment.notes[category].length;
    const found = fragment.french?.[category].length ?? wanted;
    if (found !== wanted) {
      throw new Error(
        `${FRAGMENT_DIR}/${name}: ### ${category} has ${wanted} English note(s) but ${found} French note(s). After <!-- fr -->, write one French note for each English note, under the same heading.`,
      );
    }
  }
  return fragment;
}

function parseNotes(name: string, body: string, language = ""): Notes {
  if (!hasNotes(body)) {
    throw new Error(`${FRAGMENT_DIR}/${name} has no ${language}release notes.`);
  }
  const notes: Notes = { Added: [], Changed: [], Fixed: [] };
  let category: Category | null = null;
  for (const line of body.replace(/<!--[\s\S]*?-->/g, "").split("\n")) {
    if (line.trim() === "") continue;
    const heading = /^###\s+(.+?)\s*$/.exec(line);
    if (heading) {
      if (!(CATEGORIES as readonly string[]).includes(heading[1])) {
        throw new Error(
          `${FRAGMENT_DIR}/${name}: unknown heading "${heading[1]}"; use ${CATEGORIES.join(", ")}${language && ", in French too: the game translates them"}.`,
        );
      }
      category = heading[1] as Category;
    } else if (category === null) {
      throw new Error(
        `${FRAGMENT_DIR}/${name}: put notes under a ### Added, ### Changed or ### Fixed heading.`,
      );
    } else if (/^[-*+]\s/.test(line)) {
      notes[category].push(line.replace(/^[-*+]\s+/, "- ").trimEnd());
    } else if (notes[category].length > 0) {
      notes[category][notes[category].length - 1] += `\n  ${line.trim()}`;
    } else {
      throw new Error(`${FRAGMENT_DIR}/${name}: start each note with "- ".`);
    }
  }
  return notes;
}

export function isFragmentName(name: string): boolean {
  return name.endsWith(".md") && name !== "README.md";
}

export function collectFragments(directory: string): Fragment[] {
  const folder = join(directory, FRAGMENT_DIR);
  if (!existsSync(folder)) return [];
  return readdirSync(folder)
    .filter(isFragmentName)
    .sort()
    .map((name) =>
      parseFragment(name, readFileSync(join(folder, name), "utf8")),
    );
}

/** What is left to write for French players, or null when nothing is missing. */
function missingFrench(fragments: Fragment[]): string | null {
  const missing = fragments.filter(
    ({ internal, french }) => !internal && french === null,
  );
  if (missing.length === 0) return null;
  const [{ name, notes }] = missing;
  const template = CATEGORIES.filter((category) => notes[category].length > 0)
    .map((category) => {
      const items = notes[category].map((note) => {
        const words = note.slice(2).split(/\s+/);
        return `- (in French) ${words.slice(0, 8).join(" ")}${words.length > 8 ? " ..." : ""}`;
      });
      return `### ${category}\n\n${items.join("\n")}`;
    })
    .join("\n\n");
  return `The game shows release notes in English and in French, but these fragments have no French notes: ${missing.map((fragment) => `${FRAGMENT_DIR}/${fragment.name}`).join(", ")}.
Add them at the end of each file: a <!-- fr --> line, then the same headings with one French note for each English note. For ${FRAGMENT_DIR}/${name}, write:

<!-- fr -->

${template}

A change that players cannot see is marked <!-- internal --> instead (see ${FRAGMENT_DIR}/README.md).`;
}

/**
 * Validates every pending fragment. Returns how many there are and, until the
 * first release in both languages, a warning about those without French notes.
 */
export function checkPendingFragments(directory: string): {
  count: number;
  warning: string | null;
} {
  const fragments = collectFragments(directory);
  const warning = missingFrench(fragments);
  if (
    warning !== null &&
    compareVersions(readRelease(directory).version, FRENCH_REQUIRED_FROM) >= 0
  ) {
    throw new Error(warning);
  }
  return { count: fragments.length, warning };
}

function foldNotes(notes: Notes[]): string {
  return CATEGORIES.flatMap((category) => {
    const items = notes.flatMap((entry) => entry[category]);
    return items.length ? [`### ${category}\n\n${items.join("\n")}`] : [];
  }).join("\n\n");
}

function highestBump(fragments: Fragment[]): Bump {
  return fragments.reduce<Bump>(
    (top, fragment) =>
      BUMPS.indexOf(fragment.bump) > BUMPS.indexOf(top) ? fragment.bump : top,
    "patch",
  );
}

/**
 * Folds every fragment into a new dated release, in both languages, then
 * deletes the fragments.
 */
export function prepareRelease(
  directory: string,
  bump?: Bump,
  now = new Date(),
): string {
  const release = readRelease(directory);
  validateRelease(release);
  for (const { file, sections } of [release.english, release.french]) {
    if (hasNotes(sections[0].body)) {
      throw new Error(
        `${file} ## [Unreleased] has notes. Move them into ${FRAGMENT_DIR}/ fragments first.`,
      );
    }
  }
  const fragments = collectFragments(directory);
  if (fragments.length === 0) {
    throw new Error(`No fragments in ${FRAGMENT_DIR}/ to release.`);
  }
  const missing = missingFrench(fragments);
  if (missing !== null) throw new Error(missing);
  const version = nextVersion(release.version, bump ?? highestBump(fragments));
  const shown = fragments.filter(({ internal }) => !internal);
  publishRelease(
    directory,
    release,
    version,
    {
      english:
        foldNotes(shown.map(({ notes }) => notes)) ||
        "### Changed\n\n- Maintenance release. Gameplay and room rules are unchanged.",
      french:
        foldNotes(shown.flatMap(({ french }) => french ?? [])) ||
        "### Changed\n\n- Version de maintenance. Le jeu et les règles des salles ne changent pas.",
    },
    now,
  );
  for (const fragment of fragments) {
    rmSync(join(directory, FRAGMENT_DIR, fragment.name));
  }
  return version;
}

function git(directory: string, ...args: string[]): string {
  return execFileSync("git", args, {
    cwd: directory,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function packageVersionAt(directory: string, revision: string): string {
  const parsed: unknown = JSON.parse(
    git(directory, "show", `${revision}:package.json`),
  );
  const version = (parsed as { version?: unknown }).version;
  parseVersion(version);
  return version as string;
}

/**
 * A feature pull request adds a fragment and leaves both changelogs and the
 * package version alone. A release pull request (prepareRelease) does the
 * opposite: it removes fragments and changes those files. It may carry features
 * too, as long as their own fragments are folded into the release with the rest.
 */
export function checkFragments(directory: string, ref: string): void {
  checkPendingFragments(directory);
  let revision: string;
  try {
    revision = git(
      directory,
      "rev-parse",
      "--verify",
      "--end-of-options",
      `${ref}^{commit}`,
    ).trim();
  } catch {
    throw new Error(`Base revision ${ref} is not available; fetch it first.`);
  }
  let from = revision;
  try {
    from = git(directory, "merge-base", revision, "HEAD").trim();
  } catch {
    // A shallow CI checkout may lack the merge base; the base is its parent.
  }
  const changes = git(
    directory,
    "diff",
    "--name-status",
    "--no-renames",
    from,
    "HEAD",
  )
    .split("\n")
    .filter(Boolean)
    .map((line) => line.split("\t") as [string, string]);
  const inFragments = (path: string) =>
    path.startsWith(`${FRAGMENT_DIR}/`) &&
    isFragmentName(path.slice(FRAGMENT_DIR.length + 1));
  const added = changes.filter(
    ([status, path]) => status === "A" && inFragments(path),
  );
  const removed = changes.filter(
    ([status, path]) => status === "D" && inFragments(path),
  );
  // Adding the French file to a repository that had none is not an edit.
  const changelogEdited = changes.some(
    ([status, path]) =>
      path === CHANGELOG || (path === FRENCH_CHANGELOG && status !== "A"),
  );
  const versionChanged =
    compareVersions(
      readRelease(directory).version,
      packageVersionAt(directory, from),
    ) !== 0;
  if (changelogEdited || versionChanged) {
    if (removed.length === 0 || added.length > 0) {
      throw new Error(
        `Don't edit ${CHANGELOG}, ${FRENCH_CHANGELOG} or the package version in a feature pull request: add a fragment in ${FRAGMENT_DIR}/ instead. Only a release (pnpm release:prepare) changes them, and it leaves no new fragment behind.${added.length > 0 ? ` Still pending here: ${added.map(([, path]) => path).join(", ")}.` : ""}`,
      );
    }
    return;
  }
  if (added.length === 0) {
    throw new Error(
      `Every pull request needs release notes: add a fragment such as ${FRAGMENT_DIR}/my-change.md (see ${FRAGMENT_DIR}/README.md).`,
    );
  }
}
