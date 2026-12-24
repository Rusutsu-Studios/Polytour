import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  checkFragments,
  checkPendingFragments,
  collectFragments,
  parseFragment,
  prepareRelease,
} from "./fragments.ts";
import { readRelease, validateBase, validateRelease } from "./release.ts";

const NOW = new Date("2026-10-04T12:00:00Z");
const CHANGELOG =
  "# Changelog\n\n## [Unreleased]\n\n## [1.2.3] - 2026-10-01\n\n- First playable prototype.\n";
const FRENCH_CHANGELOG =
  "# Nouveautés\n\n## [Unreleased]\n\n## [1.2.3] - 2026-10-01\n\n- Premier prototype jouable.\n";
const FIX_ONE =
  "### Fixed\n\n- Fix one.\n\n<!-- fr -->\n\n### Fixed\n\n- Correction un.\n";
const FIX_TWO =
  "### Fixed\n\n- Fix two.\n\n<!-- fr -->\n\n### Fixed\n\n- Correction deux.\n";
const FEATURE =
  "### Added\n\n- Feature.\n\n<!-- fr -->\n\n### Added\n\n- Nouveauté.\n";

function write(directory: string, file: string, content: string): void {
  mkdirSync(dirname(join(directory, file)), { recursive: true });
  writeFileSync(join(directory, file), content);
}

function git(directory: string, ...args: string[]): string {
  return execFileSync("git", args, {
    cwd: directory,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "Release Test",
      GIT_AUTHOR_EMAIL: "release-test@example.invalid",
      GIT_COMMITTER_NAME: "Release Test",
      GIT_COMMITTER_EMAIL: "release-test@example.invalid",
    },
  });
}

function commit(directory: string, message: string): string {
  git(directory, "add", "-A");
  git(directory, "commit", "--quiet", "-m", message);
  return git(directory, "rev-parse", "HEAD").trim();
}

function fixture(): string {
  const directory = mkdtempSync(join(tmpdir(), "polytour-fragment-test-"));
  git(directory, "init", "--quiet");
  write(
    directory,
    "package.json",
    `${JSON.stringify({ name: "fixture", version: "1.2.3" }, null, 2)}\n`,
  );
  write(directory, "CHANGELOG.md", CHANGELOG);
  write(directory, "CHANGELOG.fr.md", FRENCH_CHANGELOG);
  write(directory, "changelog.d/README.md", "How to write a fragment.\n");
  return directory;
}

function cleanup(directory: string): void {
  const target = resolve(directory);
  assert.equal(dirname(target), resolve(tmpdir()));
  assert.match(basename(target), /^polytour-fragment-test-[a-zA-Z0-9]+$/);
  rmSync(target, { recursive: true, force: true });
}

test("fragments parse categories, multi-line notes and the bump marker", () => {
  const fragment = parseFragment(
    "a.md",
    "<!-- bump: minor -->\n\n### Added\n\n- A thing that\n  wraps (#1).\n- Another.\n\n### Fixed\n\n- A bug.\n",
  );
  assert.equal(fragment.bump, "minor");
  assert.deepEqual(fragment.notes.Added, [
    "- A thing that\n  wraps (#1).",
    "- Another.",
  ]);
  assert.deepEqual(fragment.notes.Fixed, ["- A bug."]);
  assert.equal(parseFragment("b.md", "### Fixed\n\n- x\n").bump, "patch");
});

test("empty, headingless or oddly headed fragments are rejected", () => {
  assert.throws(
    () => parseFragment("a.md", "### Added\n\n"),
    /no release notes/,
  );
  assert.throws(
    () => parseFragment("a.md", "- loose note\n"),
    /under a ### Added/,
  );
  assert.throws(
    () => parseFragment("a.md", "### Other\n\n- x\n"),
    /unknown heading/,
  );
  assert.throws(
    () => parseFragment("a.md", "### Added\n\nloose\n"),
    /start each note/,
  );
});

test("a fragment holds the same notes in English and in French", () => {
  const fragment = parseFragment(
    "a.md",
    "<!-- bump: minor -->\r\n### Added\r\n\r\n- One.\r\n- Two.\r\n\r\n### Fixed\r\n\r\n- Three.\r\n\r\n<!-- fr -->\r\n\r\n### Added\r\n\r\n- Un, qui passe\r\n  à la ligne.\r\n- Deux.\r\n\r\n### Fixed\r\n\r\n- Trois.\r\n",
  );
  assert.equal(fragment.bump, "minor");
  assert.deepEqual(fragment.notes, {
    Added: ["- One.", "- Two."],
    Changed: [],
    Fixed: ["- Three."],
  });
  assert.deepEqual(fragment.french, {
    Added: ["- Un, qui passe\n  à la ligne.", "- Deux."],
    Changed: [],
    Fixed: ["- Trois."],
  });
});

test("French notes that do not match the English ones are rejected", () => {
  const english = "### Added\n\n- One.\n- Two.\n";
  for (const [french, reason] of [
    ["### Added\n\n- Un.\n", /2 English note\(s\) but 1 French note\(s\)/],
    [
      "### Added\n\n- Un.\n- Deux.\n\n### Fixed\n\n- Trois.\n",
      /### Fixed has 0 English note\(s\) but 1 French/,
    ],
    ["### Changed\n\n- Un.\n- Deux.\n", /### Added has 2 English/],
    ["### Ajouts\n\n- Un.\n- Deux.\n", /in French too: the game translates/],
    ["", /has no French release notes/],
    [
      "### Added\n\n- Un.\n- Deux.\n\n<!-- fr -->\n",
      /more than one <!-- fr --> line/,
    ],
  ] as const) {
    assert.throws(
      () => parseFragment("a.md", `${english}\n<!-- fr -->\n\n${french}`),
      reason,
    );
  }
});

test("a player fragment without French is refused with the lines to write", () => {
  const directory = fixture();
  try {
    write(
      directory,
      "changelog.d/internal.md",
      "<!-- internal -->\n### Fixed\n\n- Repair CI.\n",
    );
    write(directory, "changelog.d/one.md", FIX_ONE);
    assert.deepEqual(checkPendingFragments(directory), {
      count: 2,
      warning: null,
    });
    const base = commit(directory, "base");
    write(
      directory,
      "changelog.d/english.md",
      "### Added\n\n- Bots now greet every player who enters the room\n  with a wave.\n\n### Fixed\n\n- A bug.\n",
    );
    commit(directory, "English only");
    const refusal = (error: Error) => {
      assert.match(
        error.message,
        /no French notes: changelog\.d\/english\.md\./,
      );
      assert.ok(
        error.message.includes(
          "<!-- fr -->\n\n### Added\n\n- (in French) Bots now greet every player who enters the ...\n\n### Fixed\n\n- (in French) A bug.\n",
        ),
        error.message,
      );
      return true;
    };
    assert.throws(() => checkPendingFragments(directory), refusal);
    assert.throws(() => checkFragments(directory, base), refusal);
    assert.throws(() => prepareRelease(directory, undefined, NOW), refusal);
    assert.equal(collectFragments(directory).length, 3);
    assert.equal(readRelease(directory).version, "1.2.3");
  } finally {
    cleanup(directory);
  }
});

test("until 0.9.0 is out, waiting English fragments are only reported, never released", () => {
  const directory = fixture();
  try {
    for (const [file, content] of [
      ["package.json", JSON.stringify({ name: "fixture", version: "0.8.0" })],
      ["CHANGELOG.md", CHANGELOG.replace("1.2.3", "0.8.0")],
      ["CHANGELOG.fr.md", FRENCH_CHANGELOG.replace("1.2.3", "0.8.0")],
    ]) {
      write(directory, file, content);
    }
    const base = commit(directory, "base");
    write(
      directory,
      "changelog.d/english.md",
      "<!-- bump: minor -->\n### Added\n\n- Feature.\n",
    );
    commit(directory, "English only");
    const { count, warning } = checkPendingFragments(directory);
    assert.equal(count, 1);
    assert.match(warning ?? "", /changelog\.d\/english\.md/);
    checkFragments(directory, base);
    assert.throws(
      () => prepareRelease(directory, undefined, NOW),
      /no French notes/,
    );

    write(
      directory,
      "changelog.d/english.md",
      `<!-- bump: minor -->\n${FEATURE}`,
    );
    assert.equal(prepareRelease(directory, undefined, NOW), "0.9.0");
    write(directory, "changelog.d/next.md", "### Added\n\n- Feature.\n");
    assert.throws(() => checkPendingFragments(directory), /no French notes/);
  } finally {
    cleanup(directory);
  }
});

test("release prepare folds fragments into a dated section, bumps and deletes them", () => {
  const directory = fixture();
  try {
    write(directory, "changelog.d/one.md", FIX_ONE);
    write(
      directory,
      "changelog.d/two.md",
      "<!-- bump: minor -->\n### Added\n\n- Add two.\n\n### Fixed\n\n- Fix two.\n\n<!-- fr -->\n\n### Added\n\n- Ajout deux.\n\n### Fixed\n\n- Correction deux.\n",
    );
    assert.equal(prepareRelease(directory, undefined, NOW), "1.3.0");
    assert.equal(
      JSON.parse(readFileSync(join(directory, "package.json"), "utf8")).version,
      "1.3.0",
    );
    assert.equal(
      readFileSync(join(directory, "CHANGELOG.md"), "utf8"),
      "# Changelog\n\n## [Unreleased]\n\n## [1.3.0] - 2026-10-04\n\n### Added\n\n- Add two.\n\n### Fixed\n\n- Fix one.\n- Fix two.\n\n## [1.2.3] - 2026-10-01\n\n- First playable prototype.\n",
    );
    assert.equal(
      readFileSync(join(directory, "CHANGELOG.fr.md"), "utf8"),
      "# Nouveautés\n\n## [Unreleased]\n\n## [1.3.0] - 2026-10-04\n\n### Added\n\n- Ajout deux.\n\n### Fixed\n\n- Correction un.\n- Correction deux.\n\n## [1.2.3] - 2026-10-01\n\n- Premier prototype jouable.\n",
    );
    validateRelease(readRelease(directory));
    assert.equal(collectFragments(directory).length, 0);
    assert.ok(existsSync(join(directory, "changelog.d/README.md")));
  } finally {
    cleanup(directory);
  }
});

test("release prepare honours an explicit bump and refuses to run empty or with Unreleased notes", () => {
  const directory = fixture();
  try {
    assert.throws(
      () => prepareRelease(directory, "patch", NOW),
      /No fragments/,
    );
    write(directory, "changelog.d/one.md", FIX_ONE);
    assert.equal(prepareRelease(directory, "major", NOW), "2.0.0");
    write(directory, "changelog.d/two.md", FIX_TWO);
    for (const file of ["CHANGELOG.md", "CHANGELOG.fr.md"]) {
      write(
        directory,
        file,
        readFileSync(join(directory, file), "utf8").replace(
          "## [Unreleased]\n",
          "## [Unreleased]\n\n- Legacy note.\n",
        ),
      );
    }
    assert.throws(
      () => prepareRelease(directory, undefined, NOW),
      /Move them into/,
    );
    assert.ok(existsSync(join(directory, "changelog.d/two.md")));
  } finally {
    cleanup(directory);
  }
});

test("internal fragments count for the bump but stay out of mixed player notes", () => {
  const directory = fixture();
  try {
    write(
      directory,
      "changelog.d/internal.md",
      "<!-- bump: minor -->\n<!-- internal -->\n### Fixed\n\n- Repair CI.\n",
    );
    write(
      directory,
      "changelog.d/player.md",
      "### Fixed\n\n- Restore room reconnection.\n\n<!-- fr -->\n\n### Fixed\n\n- Le retour dans une salle marche à nouveau.\n",
    );
    assert.equal(collectFragments(directory)[0].internal, true);
    assert.equal(prepareRelease(directory, undefined, NOW), "1.3.0");
    const notes = readFileSync(join(directory, "CHANGELOG.md"), "utf8");
    assert.match(notes, /Restore room reconnection/);
    assert.doesNotMatch(notes, /Repair CI|Maintenance release/);
    const french = readFileSync(join(directory, "CHANGELOG.fr.md"), "utf8");
    assert.match(french, /Le retour dans une salle marche à nouveau/);
    assert.doesNotMatch(french, /Repair CI|Version de maintenance/);
    assert.equal(collectFragments(directory).length, 0);
  } finally {
    cleanup(directory);
  }
});

test("internal-only releases get a truthful maintenance note and still require valid notes", () => {
  const directory = fixture();
  try {
    assert.throws(
      () => parseFragment("internal.md", "<!-- internal -->\n"),
      /no release notes/,
    );
    write(
      directory,
      "changelog.d/internal.md",
      "<!-- internal -->\n### Fixed\n\n- Repair CI.\n",
    );
    assert.equal(prepareRelease(directory, undefined, NOW), "1.2.4");
    const notes = readFileSync(join(directory, "CHANGELOG.md"), "utf8");
    assert.match(
      notes,
      /Maintenance release. Gameplay and room rules are unchanged/,
    );
    assert.doesNotMatch(notes, /Repair CI/);
    assert.match(
      readFileSync(join(directory, "CHANGELOG.fr.md"), "utf8"),
      /Version de maintenance\. Le jeu et les règles des salles ne changent pas/,
    );
  } finally {
    cleanup(directory);
  }
});

test("a feature pull request needs a fragment and must leave the changelog and version alone", () => {
  const directory = fixture();
  try {
    const base = commit(directory, "base");
    write(directory, "src.txt", "change");
    commit(directory, "no notes");
    assert.throws(() => checkFragments(directory, base), /needs release notes/);

    write(directory, "changelog.d/feature.md", FEATURE);
    const feature = commit(directory, "fragment");
    checkFragments(directory, base);

    for (const [file, text] of [
      ["CHANGELOG.md", `${CHANGELOG}\n- sneaky edit\n`],
      ["CHANGELOG.fr.md", `${FRENCH_CHANGELOG}\n- modification discrète\n`],
    ]) {
      write(directory, file, text);
      commit(directory, `edit ${file}`);
      assert.throws(() => checkFragments(directory, base), /add a fragment/);
      git(directory, "reset", "--quiet", "--hard", feature);
    }
  } finally {
    cleanup(directory);
  }
});

test("a version bump in a feature pull request is rejected but a release pull request passes", () => {
  const directory = fixture();
  try {
    write(directory, "changelog.d/feature.md", FEATURE);
    const base = commit(directory, "base with a pending fragment");

    write(
      directory,
      "package.json",
      `${JSON.stringify({ name: "fixture", version: "1.2.4" }, null, 2)}\n`,
    );
    write(directory, "changelog.d/other.md", FIX_TWO);
    commit(directory, "bump while adding a fragment");
    assert.throws(() => checkFragments(directory, base), /add a fragment/);

    git(directory, "reset", "--quiet", "--hard", base);
    prepareRelease(directory, undefined, NOW);
    commit(directory, "release");
    checkFragments(directory, base);
  } finally {
    cleanup(directory);
  }
});

test("a pull request may carry features and the release that announces them", () => {
  const directory = fixture();
  try {
    write(directory, "changelog.d/pending.md", FIX_ONE);
    const base = commit(directory, "base with a pending fragment");

    write(directory, "src.txt", "feature");
    write(directory, "changelog.d/feature.md", FEATURE);
    commit(directory, "feature with its own fragment");
    checkFragments(directory, base);

    // One consolidated fragment may replace all the pending ones.
    rmSync(join(directory, "changelog.d/pending.md"));
    rmSync(join(directory, "changelog.d/feature.md"));
    write(
      directory,
      "changelog.d/release.md",
      `<!-- bump: minor -->\n\n${FEATURE}`,
    );
    assert.equal(prepareRelease(directory, undefined, NOW), "1.3.0");
    commit(directory, "release");
    checkFragments(directory, base);
    const release = readRelease(directory);
    validateRelease(release);
    validateBase(directory, release, base);

    // Main moved on meanwhile: its new fragment waits for the next release.
    const branch = git(directory, "rev-parse", "HEAD").trim();
    git(directory, "switch", "--quiet", "--detach", base);
    write(directory, "changelog.d/later.md", FIX_TWO);
    const main = commit(directory, "another pull request");
    git(directory, "switch", "--quiet", "--detach", branch);
    checkFragments(directory, main);

    write(directory, "changelog.d/late.md", FIX_TWO);
    commit(directory, "a fragment after the release");
    assert.throws(
      () => checkFragments(directory, base),
      /Still pending here: changelog\.d\/late\.md/,
    );
  } finally {
    cleanup(directory);
  }
});

test("adding the French history is no release, changing it afterwards is refused", () => {
  const directory = fixture();
  try {
    rmSync(join(directory, "CHANGELOG.fr.md"));
    const base = commit(directory, "English only");
    write(directory, "CHANGELOG.fr.md", FRENCH_CHANGELOG);
    write(directory, "changelog.d/feature.md", FEATURE);
    const adopted = commit(directory, "French history");
    checkFragments(directory, base);

    rmSync(join(directory, "changelog.d/feature.md"));
    write(directory, "changelog.d/other.md", FIX_TWO);
    write(
      directory,
      "CHANGELOG.fr.md",
      FRENCH_CHANGELOG.replace("Premier", "Tout premier"),
    );
    commit(directory, "reword");
    assert.throws(
      () => checkFragments(directory, adopted),
      /CHANGELOG\.fr\.md/,
    );
  } finally {
    cleanup(directory);
  }
});

test("the CLIs report usage errors and a clean fragment directory", () => {
  const directory = fixture();
  try {
    const run = (script: string, args: string[]) =>
      spawnSync(
        process.execPath,
        [fileURLToPath(new URL(script, import.meta.url)), ...args],
        {
          cwd: directory,
          encoding: "utf8",
        },
      );
    assert.notEqual(run("./release-prepare.ts", ["huge"]).status, 0);
    assert.notEqual(run("./release-prepare.ts", []).status, 0);
    write(directory, "changelog.d/ok.md", FIX_ONE);
    assert.match(
      run("./check-fragments.ts", []).stdout,
      /1 changelog fragment/,
    );
    write(directory, "changelog.d/bad.md", "no headings\n");
    assert.notEqual(run("./check-fragments.ts", []).status, 0);
  } finally {
    cleanup(directory);
  }
});
