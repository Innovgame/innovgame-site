<img src="public/favicon.svg" width="48" height="48" alt="橙子的技术小栈">

# 橙子的技术小栈 · innovgame-site

A full-stack developer’s personal site and open-source Web 3D portfolio.

[简体中文](README.md) · **English**

[![CI (master)](https://github.com/Innovgame/innovgame-site/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/Innovgame/innovgame-site/actions/workflows/ci.yml)
[![MIT License](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

## About

The home page uses GSAP ScrollTrigger to synchronize scrolling with an interactive Three.js HUD across four acts: an introduction, two open-source projects, and contact information. In the opening act, visitors can drag to rotate the sculpture and click to switch its mode. The site offers light and dark themes and respects the system’s `prefers-reduced-motion` setting.

- **[fast-3mf-loader](https://github.com/Innovgame/fast-3mf-loader)** showcases the browser-based 3MF pipeline, from streaming SAX parsing and Web Worker processing to building a Three.js model.
- **[meshquilt](https://github.com/Innovgame/meshquilt)** showcases how triangle meshes are split into independent chunks, aligned to a shared quantization grid, and packed into an MQLT container with optional Draco encoding in a worker.

Both project detail views are accessible from the home page and include pipeline diagrams and links to online demos.

## Tech Stack

- Vite 8, React 19 (`react`, `react-dom`), and TypeScript 5.9
- Tailwind CSS v4, integrated via `@tailwindcss/vite`
- Three.js, GSAP (ScrollTrigger), and Lucide React
- Inter, JetBrains Mono, and Michroma self-hosted via Fontsource

## Web App Layout

```text
src/
├── App.tsx          # App shell, scroll chapters, and project navigation
├── components/      # UI components, 3D scene, and project diagrams
├── data/            # Site and project data
└── styles/          # Global styles, theme variables, and HUD styles
public/              # Site favicon and third-party license notices
.github/workflows/   # CI and GitHub Pages deployment
```

## Local Development

Use Node.js 22 or later and pnpm 10 or later. If you use Node.js 22, choose version 22.13 or later to meet the build dependencies’ requirements.

```bash
pnpm install
pnpm dev
```

| Command | Purpose |
| --- | --- |
| `pnpm dev` | Start the Vite development server |
| `pnpm typecheck` | Run the TypeScript type checker |
| `pnpm build` | Check types and generate `dist/` |
| `pnpm preview` | Preview the production build locally after running `pnpm build` |

## Deployment

- **GitHub Pages**. In **Settings → Pages → Build and deployment**, select **GitHub Actions** as the source. The workflow builds and publishes `dist/` on pushes to `master` or when run manually. [Deployment workflow](.github/workflows/pages.yml)
- **Other static hosts**. Run `pnpm build` and upload the contents of `dist/` to the host’s publish directory. The Vite setting `base: "./"` produces relative asset URLs so the site can be hosted at a domain root or under a subpath. [Vite configuration](vite.config.ts)

## Third-Party Assets and Licenses

- Inter, JetBrains Mono, and Michroma are licensed under the SIL Open Font License 1.1. [Inter](public/licenses/inter.txt) · [JetBrains Mono](public/licenses/jetbrains-mono.txt) · [Michroma](public/licenses/michroma.txt)
- The GitHub mark used on the site comes from Octicons and is MIT-licensed. [Octicons](public/licenses/octicons.txt)

## License

The website’s source code is MIT-licensed and available for learning and reference. The author retains ownership of their personal identity and branding. [MIT License](LICENSE)
