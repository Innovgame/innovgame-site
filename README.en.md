<p align="center">
  <img src="public/favicon.svg" width="56" height="56" alt="橙子的技术小栈">
</p>

<h1 align="center">橙子的技术小栈 · innovgame-site</h1>
<h3 align="center">
  Open-source Web 3D portfolio and interactive performance labs.<br />
  Four-act scroll stage. Dual-theme engineering HUD.
</h3>

<p align="center">
  <a href="README.md">简体中文</a>
  ·
  <strong>English</strong>
</p>

<p align="center">
  <a href="https://innovgame.github.io/innovgame-site/"><img alt="website" src="https://img.shields.io/badge/site-innovgame.github.io-F26A2E"></a>
  <a href="https://github.com/Innovgame/innovgame-site/releases"><img alt="version" src="https://img.shields.io/github/v/release/Innovgame/innovgame-site?color=0368FF&label=version"></a>
  <a href="https://github.com/Innovgame/innovgame-site/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/Innovgame/innovgame-site/ci.yml?branch=master&label=ci"></a>
  <a href="LICENSE"><img alt="license" src="https://img.shields.io/github/license/Innovgame/innovgame-site?color=FF2B6E"></a>
</p>

<a href="https://innovgame.github.io/innovgame-site/"><img alt="innovgame-site WebGL2 dark 3D stage preview" src="docs/images/hero-preview.png"></a>

```bash
pnpm install
pnpm dev
```

Live site: [https://innovgame.github.io/innovgame-site/](https://innovgame.github.io/innovgame-site/)

## Table of Contents

1. [Highlights](#highlights)
2. [Interactive 3D Labs](#interactive-3d-labs)
3. [Tech Stack & Layout](#tech-stack--layout)
4. [Local Development & Deployment](#local-development--deployment)
5. [Docs & Changelog](#docs--changelog)
6. [License & Third-Party Assets](#license--third-party-assets)

## Highlights

- **Four-act smooth-scroll 3D stage.** Synchronizes Lenis smooth scrolling, GSAP ScrollTrigger, and a Three.js WebGL2 MSAA pipeline; opens with a 1px calibration reticle reveal and supports elastic turntable dragging and smooth view resets.
- **3MF Stream Lab benchmark.** Compares `SAX + 4-Worker` against single-thread `DOM` parsing right on the 3D stage, showing parse time, peak memory meter, main-thread stall vs. instant 60 FPS recovery.
- **MQLT Quant Lab watertight stitching.** Demonstrates 4-Worker parallel burst decode, real-time `4b / 6b / 8b / 10b` GPU vertex quantization compression (`68.4 MB → 4.2 MB` at `6b`), and a live shared-grid watertight vs. per-chunk seam crack comparison.
- **Dual-theme HUD and accessibility.** Zero-React-rerender direct-DOM telemetry dock, adaptive dark and light studio scenes, collision-free layouts from desktop to mobile, and full `prefers-reduced-motion` support.

## Interactive 3D Labs

The four-act home page presents an introduction, two interactive open-source 3D labs, and contact links. Opening either project reveals its detail drawer with pipeline diagrams, core mechanisms, and live demo links.

| Project | 3D Lab | Key Demonstrations | Links |
| --- | --- | --- | --- |
| [`fast-3mf-loader`](https://github.com/Innovgame/fast-3mf-loader) | **3MF Stream Lab** | `SAX + 4-Worker` vs. `DOM` A/B benchmark, peak memory meter, two-wave 8-part streaming assembly, explode, and click-to-inspect | [GitHub](https://github.com/Innovgame/fast-3mf-loader) · [Live Demo](https://innovgame.github.io/fast-3mf-loader/) |
| [`meshquilt`](https://github.com/Innovgame/meshquilt) | **MQLT Quant Lab** | 4-Worker parallel burst decode, real-time `4b–10b` GPU vertex quantization ratio, shared watertight stitching vs. per-chunk seam cracks | [GitHub](https://github.com/Innovgame/meshquilt) · [Live Demo](https://innovgame.github.io/meshquilt/) |

## Tech Stack & Layout

| Area | Stack |
| --- | --- |
| Framework & Build | Vite 8, React 19, TypeScript 5.9, Tailwind CSS v4 (`@tailwindcss/vite`) |
| 3D & Motion | Three.js (WebGL2 MSAA FBO + custom shaders), GSAP (ScrollTrigger), Lenis |
| Typography & Icons | Self-hosted Archivo Variable, Inter Variable, and JetBrains Mono Variable via Fontsource; Lucide React |

```text
src/
├── App.tsx                 # App shell, routing, and drawer state
├── components/
│   ├── hero3d/             # WebGL2 3D stage, custom shaders, turntable controls, and LabDock telemetry
│   ├── diagrams/           # Project pipeline diagrams
│   └── icons/              # Brand mark and vector icons
├── data/                   # Site config and extensible project metadata
└── styles/                 # Global styles, dual-theme tokens, and HUD styles
public/                     # Site favicon and third-party license notices
.github/workflows/          # CI checks and GitHub Pages deployment
```

## Local Development & Deployment

Requires Node.js 22+ (`>= 22.13` recommended on 22.x) and pnpm 10+ (`pnpm@10.33.0` recommended).

| Command | Purpose |
| --- | --- |
| `pnpm dev` | Start the Vite development server |
| `pnpm typecheck` | Run the TypeScript type checker |
| `pnpm build` | Type-check and build production assets into `dist/` |
| `pnpm preview` | Preview the `dist/` build locally (run `pnpm build` first) |

### Deployment

- **GitHub Pages.** In **Settings → Pages → Build and deployment**, set the source to **GitHub Actions**. Pushing to `master` or running the workflow manually builds and publishes `dist/`. [Deployment workflow](.github/workflows/pages.yml)
- **Other static hosts.** Run `pnpm build` and upload `dist/` to your static hosting directory. `base: "./"` in [vite.config.ts](vite.config.ts) generates relative asset paths for root domains or subpaths.

## Docs & Changelog

- [Live Site](https://innovgame.github.io/innovgame-site/)
- [Changelog](CHANGELOG.md)
- [GitHub Releases](https://github.com/Innovgame/innovgame-site/releases)
- [简体中文 README](README.md)

## License & Third-Party Assets

- Website source code is [MIT licensed](LICENSE) for learning and reference. Personal identity and branding remain owned by the author.
- Archivo, Inter, and JetBrains Mono are licensed under the SIL Open Font License 1.1. [Inter](public/licenses/inter.txt) · [JetBrains Mono](public/licenses/jetbrains-mono.txt)
- The GitHub mark comes from Octicons and is MIT-licensed. [Octicons](public/licenses/octicons.txt)

---

橙子的技术小栈 · innovgame-site © 2026 Innovgame
