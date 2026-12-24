import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  existsSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

const STABLE_VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const RELEASE_HEADING = /^## \[([^\]]+)\](?: - (\d{4}-\d{2}-\d{2}))?$/;
export const CHANGELOG = "CHANGELOG.md";
/** The French twin: the same releases, dates, headings and number of notes. */
export const FRENCH_CHANGELOG = "CHANGELOG.fr.md";

export type Bump = "patch" | "minor" | "major";
export type Section = {
  version: string;
  heading: string;
  body: string;
  start: number;
  end: number;
};
/** One language of the release notes. */
export type History = {
  file: string;
  /** The file as it is on disk, for a faithful rollback. */
  original: string;
  text: string;
  sections: Section[];
};
export type Release = {
  packageText: string;
  packageData: Record<string, unknown>;
  version: string;
  english: History;
  french: History;
};
export type FileChange = { file: string; before: string; after: string };

type FileOperations = {
  write: (path: string, content: string) => void;
  rename: (source: string, destination: string) => void;
};

const FILE_OPERATIONS: FileOperations = {
  write: (path, content) => writeFileSync(path, content, { flag: "wx" }),
  rename: renameSync,
};

export function parseVersion(value: unknown): [bigint, bigint, bigint] {
  if (
    typeof value !== "string" ||
    value.trim() !== value ||
    !STABLE_VERSION.test(value)
  ) {
    throw new Error(
      `Invalid release version ${JSON.stringify(value)}: expected stable MAJOR.MINOR.PATCH without leading zeroes.`,
    );
  }
  const [major, minor, patch] = value.split(".").map(BigInt);
  return [major, minor, patch];
}

export function compareVersions(left: string, right: string): number {
  const a = parseVersion(left);
  const b = parseVersion(right);
  for (let index = 0; index < 3; index += 1) {
    if (a[index] < b[index]) return -1;
    if (a[index] > b[index]) return 1;
  }
  return 0;
}

function parsePackage(text: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(text);
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("package.json must contain a JSON object.");
  }
  return parsed as Record<string, unknown>;
}

export function hasNotes(body: string): boolean {
  return body
    .replace(/<!--[\s\S]*?-->/g, "")
    .split("\n")
    .some((line) => {
      const content = line
        .trim()
        .replace(/^(?:[-*+]\s*|\d+[.)]\s*)/, "")
        .trim();
      return content !== "" && !/^#{1,6}(?:\s|$)/.test(content);
    });
}

export function parseChangelog(text: string, file = CHANGELOG): Section[] {
  const normalized = text.replace(/\r\n/g, "\n");
  const headings = [...normalized.matchAll(/^## .+$/gm)];
  const sections = headings.map((match, index) => {
    const heading = match[0];
    const parsed = RELEASE_HEADING.exec(heading);
    if (!parsed) {
      throw new Error(`Invalid ${file} release heading: ${heading}`);
    }
    const [, version, date] = parsed;
    if (version === "Unreleased") {
      if (date !== undefined) {
        throw new Error(
          `The Unreleased section of ${file} must not have a release date.`,
        );
      }
    } else {
      parseVersion(version);
      if (
        date === undefined ||
        !Number.isFinite(Date.parse(`${date}T00:00:00Z`)) ||
        new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date
      ) {
        throw new Error(
          `Release ${version} in ${file} must have a valid YYYY-MM-DD date.`,
        );
      }
    }
    const start = match.index;
    const end = headings[index + 1]?.index ?? normalized.length;
    return {
      version,
      heading,
      body: normalized.slice(start + heading.length, end).trim(),
      start,
      end,
    };
  });
  if (
    sections[0]?.version !== "Unreleased" ||
    sections.filter((section) => section.version === "Unreleased").length !== 1
  ) {
    throw new Error(
      `${file} must start with exactly one ## [Unreleased] section.`,
    );
  }
  const seen = new Set<string>();
  for (const [index, section] of sections.entries()) {
    if (seen.has(section.version)) {
      throw new Error(`Duplicate ${file} section ${section.version}.`);
    }
    seen.add(section.version);
    if (
      index > 1 &&
      compareVersions(sections[index - 1].version, section.version) <= 0
    ) {
      throw new Error(`${file} releases must be in decreasing version order.`);
    }
  }
  return sections;
}

function readHistory(directory: string, file: string): History {
  const path = join(directory, file);
  if (!existsSync(path)) {
    throw new Error(
      `${file} is missing. ${CHANGELOG} holds the English release notes and ${FRENCH_CHANGELOG} the same notes in French.`,
    );
  }
  const original = readFileSync(path, "utf8");
  const text = original.replace(/\r\n/g, "\n");
  return { file, original, text, sections: parseChangelog(text, file) };
}

export function readRelease(directory: string): Release {
  const packageText = readFileSync(join(directory, "package.json"), "utf8");
  const packageData = parsePackage(packageText);
  parseVersion(packageData.version);
  return {
    packageText,
    packageData,
    version: packageData.version as string,
    english: readHistory(directory, CHANGELOG),
    french: readHistory(directory, FRENCH_CHANGELOG),
  };
}

/** The headings of a release, each with its number of notes or paragraphs. */
function outline(body: string): { heading: string; notes: number }[] {
  const groups = [{ heading: "", notes: 0 }];
  let previous = "";
  for (const line of body.replace(/<!--[\s\S]*?-->/g, "").split("\n")) {
    if (/^#{1,6}\s/.test(line)) {
      groups.push({ heading: line.trim(), notes: 0 });
    } else if (
      /^[-*+]\s/.test(line) ||
      (/^\S/.test(line) && (previous === "" || previous.startsWith("#")))
    ) {
      groups[groups.length - 1].notes += 1;
    }
    previous = line.trim();
  }
  return groups.filter(({ heading, notes }) => heading !== "" || notes > 0);
}

/** Players read either file, so both must tell the same releases note for note. */
function validateTwins({ english, french }: Release): void {
  const length = Math.max(english.sections.length, french.sections.length);
  for (let index = 0; index < length; index += 1) {
    const original = english.sections[index];
    const translated = french.sections[index];
    if (original?.heading !== translated?.heading) {
      throw new Error(
        `${french.file} must list the same releases and dates as ${english.file}: expected ${original ? `"${original.heading}"` : "nothing more"}, found ${translated ? `"${translated.heading}"` : "nothing"}.`,
      );
    }
    const wanted = outline(original.body);
    const found = outline(translated.body);
    const headings = (groups: typeof wanted) =>
      groups.map(({ heading }) => heading || "notes without a heading");
    if (headings(wanted).join() !== headings(found).join()) {
      throw new Error(
        `${french.file} section ${original.version} must keep the English headings of ${english.file}, in the same order: expected ${headings(wanted).join(", ") || "no notes"}, found ${headings(found).join(", ") || "no notes"}.`,
      );
    }
    for (const [group, { heading, notes }] of wanted.entries()) {
      if (found[group].notes !== notes) {
        throw new Error(
          `${french.file} section ${original.version} has ${found[group].notes} note(s)${heading && ` under ${heading}`} where ${english.file} has ${notes}. Write one French note for each English note.`,
        );
      }
    }
  }
}

export function validateRelease(release: Release, tag?: string): void {
  const newest = release.english.sections[1];
  if (newest?.version !== release.version) {
    throw new Error(
      `package.json version ${release.version} must match the newest ${CHANGELOG} release section.`,
    );
  }
  if (!hasNotes(newest.body)) {
    throw new Error(
      `${CHANGELOG} release ${release.version} has no release notes.`,
    );
  }
  validateTwins(release);
  if (tag !== undefined && tag !== `v${release.version}`) {
    throw new Error(
      `Release tag must be v${release.version}; received ${JSON.stringify(tag)}.`,
    );
  }
}

function git(directory: string, ...args: string[]): string {
  return execFileSync("git", args, {
    cwd: directory,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

export function validateBase(
  directory: string,
  release: Release,
  ref: string,
): string {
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
  const basePackage = parsePackage(
    git(directory, "show", `${revision}:package.json`),
  );
  parseVersion(basePackage.version);
  const baseVersion = basePackage.version as string;
  if (compareVersions(release.version, baseVersion) < 0) {
    throw new Error(
      `Release version cannot decrease from ${baseVersion} to ${release.version}.`,
    );
  }
  const sectionsAtBase = (file: string): Section[] | null => {
    let text: string;
    try {
      text = git(directory, "show", `${revision}:${file}`);
    } catch {
      return null;
    }
    return parseChangelog(text, file);
  };
  // The initial adoption of this release workflow can add a changelog to a
  // repository that previously had only package.json's placeholder version, and
  // the French notes were added to a history that was already written.
  const baseSections = sectionsAtBase(CHANGELOG);
  if (baseSections === null) return baseVersion;
  const { sections } = release.english;
  const digest = (sections: Section[]) =>
    createHash("sha256")
      .update(
        JSON.stringify(
          sections.map(({ heading, body }) => ({ heading, body })),
        ),
      )
      .digest("hex");
  // One reviewed editorial rewrite; any other change to dated history still fails.
  const playerNotesRewrite =
    digest(baseSections.slice(1)) ===
      "d39871c1a8328262f0e28eba177479f95dccae6bad3ced391523415804fb8f41" &&
    digest(
      sections.filter((section) =>
        baseSections.slice(1).some((base) => base.version === section.version),
      ),
    ) === "574f999efbd56d2b33fff952ec890d35b5b622f893c2d83f5612ea149e129bb8";
  const keepsHistory = (
    { file, sections: current }: History,
    base: Section[],
    rewritten = false,
  ) => {
    for (const shipped of base.slice(1)) {
      const kept = current.find(({ version }) => version === shipped.version);
      if (
        !kept ||
        kept.heading !== shipped.heading ||
        (!rewritten && kept.body !== shipped.body)
      ) {
        throw new Error(
          `Released ${file} section ${shipped.version} differs from ${ref}; released entries are immutable.`,
        );
      }
    }
  };
  keepsHistory(release.english, baseSections, playerNotesRewrite);
  keepsHistory(release.french, sectionsAtBase(FRENCH_CHANGELOG) ?? []);
  if (
    compareVersions(release.version, baseVersion) > 0 &&
    baseSections[1]?.version !== baseVersion
  ) {
    throw new Error(
      `Base revision ${ref} has no changelog release for ${baseVersion}.`,
    );
  }
  return baseVersion;
}

export function nextVersion(version: string, bump: Bump): string {
  const [major, minor, patch] = parseVersion(version);
  switch (bump) {
    case "major":
      return `${major + 1n}.0.0`;
    case "minor":
      return `${major}.${minor + 1n}.0`;
    case "patch":
      return `${major}.${minor}.${patch + 1n}`;
    default:
      throw new Error("Usage: pnpm version:bump patch|minor|major");
  }
}

/** Dates a new release in one language and leaves its Unreleased section empty. */
function insertRelease(
  { file, original, text, sections: [unreleased] }: History,
  heading: string,
  body: string,
): FileChange {
  return {
    file,
    before: original,
    after: `${text.slice(0, unreleased.start)}## [Unreleased]\n\n${heading}\n\n${body}\n\n${text.slice(unreleased.end)}`,
  };
}

/** Writes the version and its notes, in both languages, all together. */
export function publishRelease(
  directory: string,
  release: Release,
  version: string,
  notes: { english: string; french: string },
  now: Date,
  files: FileOperations = FILE_OPERATIONS,
): void {
  if (release.english.sections.some((section) => section.version === version)) {
    throw new Error(`${CHANGELOG} already contains release ${version}.`);
  }
  const heading = `## [${version}] - ${now.toISOString().slice(0, 10)}`;
  replaceFiles(
    directory,
    [
      {
        file: "package.json",
        before: release.packageText,
        after: `${JSON.stringify({ ...release.packageData, version }, null, 2)}\n`,
      },
      insertRelease(release.english, heading, notes.english),
      insertRelease(release.french, heading, notes.french),
    ],
    files,
  );
}

export function bumpVersion(
  directory: string,
  bump: Bump,
  now = new Date(),
  files: FileOperations = FILE_OPERATIONS,
): string {
  const release = readRelease(directory);
  validateRelease(release);
  const version = nextVersion(release.version, bump);
  const english = release.english.sections[0].body;
  const french = release.french.sections[0].body;
  if (!hasNotes(english) || !hasNotes(french)) {
    throw new Error(
      `Add release notes under ## [Unreleased] in ${CHANGELOG} and ${FRENCH_CHANGELOG} before bumping the version.`,
    );
  }
  publishRelease(directory, release, version, { english, french }, now, files);
  return version;
}

function replaceFiles(
  directory: string,
  changes: FileChange[],
  files: FileOperations,
): void {
  const suffix = randomUUID();
  const staged = changes.map(({ file, before, after }) => ({
    path: join(directory, file),
    next: join(directory, `.${file}.${suffix}.new`),
    backup: join(directory, `.${file}.${suffix}.backup`),
    before,
    after,
  }));
  let replacing = false;
  let rollbackFailed = false;
  // Stage complete new files and recoverable originals before replacing any
  // destination. Each rename is atomic; the set is not crash-proof as a unit.
  try {
    for (const { next, after } of staged) files.write(next, after);
    for (const { backup, before } of staged) files.write(backup, before);
    replacing = true;
    for (const { next, path } of staged) files.rename(next, path);
  } catch (error) {
    if (replacing) {
      const rollbackErrors: unknown[] = [];
      for (const { backup, path } of staged) {
        try {
          files.rename(backup, path);
        } catch (rollbackError) {
          rollbackErrors.push(rollbackError);
        }
      }
      if (rollbackErrors.length > 0) {
        rollbackFailed = true;
        throw new AggregateError(
          [error, ...rollbackErrors],
          `Release files could not be restored. Recover the remaining backups ${staged.map(({ backup }) => backup).join(", ")}.`,
        );
      }
    }
    throw error;
  } finally {
    for (const { next, backup } of staged) {
      rmSync(next, { force: true });
      if (!rollbackFailed) rmSync(backup, { force: true });
    }
  }
}
