# Changelog fragments

Every pull request adds **one file here** describing its change, and does not
edit `CHANGELOG.md`, `CHANGELOG.fr.md` or the `package.json` version. Fragments never
collide, so pull requests can merge in any order. A release (`pnpm release:prepare`)
folds the pending fragments into both changelogs, bumps the version and deletes them.
See [docs/RELEASING.md](../docs/RELEASING.md).

The game is played in French and in English, and shows these notes in the player's
language. A fragment therefore holds every note twice: the English notes, a
`<!-- fr -->` line, then the same notes in French.

Name the file after your branch or change, for example `changelog.d/lobby-leave.md`:

```md
<!-- bump: minor -->

### Added

- A room option to ...

### Fixed

- A long note can wrap onto an indented
  continuation line.

<!-- fr -->

### Added

- Une option de la salle pour ...

### Fixed

- Une longue note peut continuer sur une
  ligne en retrait.
```

- Headings are `### Added`, `### Changed` or `### Fixed`; use only the ones you need.
- Each note starts with `- ` and describes the change a player will see.
  These notes appear in the game: omit issue numbers, code paths, protocol/state/rules
  version numbers, test counts and CI details. Describe saved-match behavior plainly.
- The French part keeps the English headings, which the game translates, and has one
  note for each English note, in the same order. Write simple, natural French with
  "vous" and the words of the interface (monopole, salle, salon, chef de salle, Tour
  du monde, carnet de voyage). Use ASCII hyphens, never an en dash or an em dash.
- Internal-only documentation, tooling or CI changes use `<!-- internal -->` on its
  own line. Keep valid headings and notes for reviewers; the fragment still counts
  for the version bump and is consumed, but its text stays out of the game, so it
  needs no French.
  For a change with both player and internal effects, write only the player notes
  here and explain implementation details in the PR description.
- The first-line `<!-- bump: minor -->` marker is optional. Patch (the default)
  is for fixes, maintenance and documentation; `minor` for a feature or a
  breaking prototype change; `major` only for a deliberate stable launch.
- `pnpm check:fragments` validates every fragment in this folder. It refuses a player
  fragment without its French notes and prints the lines to add. Until 0.9.0 is
  released it only reports them, because older fragments are still waiting here in
  English; `pnpm release:prepare` always needs both languages.
