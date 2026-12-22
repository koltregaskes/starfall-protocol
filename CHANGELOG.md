# Changelog

All notable changes to Starfall Protocol are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- CHANGELOG.md recording the project's history from its first commit.

## [0.1.0] - 2026-11-14

### Added

- Continuous integration: install, tests and build run on every push and pull
  request via `.github/workflows/ci.yml` (Node 24, npm cache), merged with PR #7.

### Changed

- Gauntlet iteration 3: hull gantries, pipes and bays added to the orbital-dock
  slice (KOL-6533).

## [0.0.x] - earlier development (2026-04-03 to 2026-08-19)

Pre-version-tag history. Listed newest first.

### Added

- 2026-08-19: dependency bumps — postcss 8.5.8 → 8.5.26 (PR #1) and
  vite 8.0.3 → 8.0.16 (PR #2).
- 2026-08-11: Gauntlet iterations 1–2 art-direction pass — lighting, panels and
  grade, taking the scene from a blockout toward a game.
- 2026-07-21: real 3D models, HDR environment lighting and bloom; physically
  based reflections replace the box-geometry scene.
- 2026-05-04: migrated the review workflow to Vite.
- 2026-04-04: public copyright notice; tightened `.gitignore` for local-only
  files.
- 2026-04-03: project created — concept site, production design bible
  (DESIGN-BIBLE.md), and the concept page turned into an interactive environment
  demo.

