# Changelog

This project tracks changes in the [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) format.

## [Unreleased]

### Added

- Added an MIT license and an English README.
- Added GitHub Actions workflows for type checking, building, and deploying to GitHub Pages.
- Added EditorConfig and Git attributes for consistent formatting and asset handling.
- Added package metadata and a dedicated `pnpm typecheck` script.

### Changed

- Expanded the Chinese README with site, development, deployment, and third-party license information.
- Extended Git ignore rules for local environment files and generated output.
- Replaced the site brand mark and favicon with the Sliced Core Orange logo.

### Removed

- Removed unrelated 3D-printable stand scripts (`scripts/`), exports (`exports/`), and the unused placeholder icon (`assets/icon.svg`).
- Removed the large background "橙子" text from the 3D hero stage and its static fallback.

## [0.1.0] - 2026-12-03

Baseline for the initial repository history through commit [`3a01f5a`][baseline].

### Added

- Initialized the repository with a README and icon. [`d5d4782`][initial]
- Added the original `innovgame-portfolio` web app, 3D-printable stand exports, and their generation scripts. [`059d11c`][portfolio]

### Changed

- Renamed the project to `innovgame-site` and updated the site to a four-act GSAP and Three.js HUD for 橙子的技术小栈. [`3a01f5a`][baseline]

[Unreleased]: https://github.com/Innovgame/innovgame-site/compare/3a01f5a...master
[0.1.0]: https://github.com/Innovgame/innovgame-site/tree/3a01f5a
[initial]: https://github.com/Innovgame/innovgame-site/commit/d5d4782
[portfolio]: https://github.com/Innovgame/innovgame-site/commit/059d11c
[baseline]: https://github.com/Innovgame/innovgame-site/commit/3a01f5a
