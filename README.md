<p align="center">
  <img src="public/favicon.svg" width="56" height="56" alt="橙子的技术小栈">
</p>

<h1 align="center">橙子的技术小栈 · innovgame-site</h1>
<h3 align="center">
  Web 3D 开源作品集与实时交互性能实验室。<br />
  四幕滚动舞台。双主题工程 HUD。
</h3>

<p align="center">
  <strong>简体中文</strong>
  ·
  <a href="README.en.md">English</a>
</p>

<p align="center">
  <a href="https://innovgame.github.io/innovgame-site/"><img alt="website" src="https://img.shields.io/badge/site-innovgame.github.io-F26A2E"></a>
  <a href="https://github.com/Innovgame/innovgame-site/releases"><img alt="version" src="https://img.shields.io/github/v/release/Innovgame/innovgame-site?color=0368FF&label=version"></a>
  <a href="https://github.com/Innovgame/innovgame-site/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/Innovgame/innovgame-site/ci.yml?branch=master&label=ci"></a>
  <a href="LICENSE"><img alt="license" src="https://img.shields.io/github/license/Innovgame/innovgame-site?color=FF2B6E"></a>
</p>

<a href="https://innovgame.github.io/innovgame-site/"><img alt="橙子的技术小栈 WebGL2 暗色 3D 舞台预览" src="docs/images/hero-preview.png"></a>

```bash
pnpm install
pnpm dev
```

在线访问：[https://innovgame.github.io/innovgame-site/](https://innovgame.github.io/innovgame-site/)

## 目录

1. [核心亮点](#核心亮点)
2. [交互 3D 实验室](#交互-3d-实验室)
3. [技术栈与目录](#技术栈与目录)
4. [本地开发与部署](#本地开发与部署)
5. [文档与变更](#文档与变更)
6. [许可与第三方资源](#许可与第三方资源)

## 核心亮点

- **四幕平滑滚动 3D 舞台。** 以 Lenis 平滑滚动、GSAP ScrollTrigger 与 Three.js WebGL2 MSAA 管线同步叙事；开场配备 1px 校准准星加载与 3D 揭示过渡，首幕支持弹性转台拖拽与平滑视角复位。
- **3MF Stream Lab 性能对比。** 在 3D 舞台中直接对比 `SAX + 4-Worker` 与 `DOM 单线程` 的单次解析表现，直观展示解析耗时、峰值内存水位条、主线程卡顿与即时恢复 60 FPS。
- **MQLT Quant Lab 零缝拼接。** 实时演示 4-Worker 分块并行解码、`4b / 6b / 8b / 10b` 四档 GPU 顶点量化压缩率（默认 `6b`：`68.4 MB → 4.2 MB`），以及共享量化零缝拼接与独立量化裂边对照。
- **双主题工程 HUD 与无障碍。** 零 React 重渲染的直写 DOM 遥测面板、深/浅色工作室场景自动切换、桌面到移动端无遮挡布局，并完整尊重系统的 `prefers-reduced-motion` 设置。

## 交互 3D 实验室

首页四幕依次呈现个人简介、两个开源项目的交互式 3D 实验室与联系方式；点击任意项目即可打开详情抽屉，查看架构流程图、核心机制与在线演示。

| 项目 | 3D 实验室 | 核心展示能力 | 链接 |
| --- | --- | --- | --- |
| [`fast-3mf-loader`](https://github.com/Innovgame/fast-3mf-loader) | **3MF Stream Lab** | `SAX + 4-Worker` vs `DOM` A/B 对比、内存水位条、8 分件两波流式装配、拆解与单件检视 | [GitHub](https://github.com/Innovgame/fast-3mf-loader) · [在线演示](https://innovgame.github.io/fast-3mf-loader/) |
| [`meshquilt`](https://github.com/Innovgame/meshquilt) | **MQLT Quant Lab** | 4-Worker 并行突发解码、`4b–10b` 实时 GPU 顶点量化压缩率、共享量化零缝拼接 vs 独立裂边对照 | [GitHub](https://github.com/Innovgame/meshquilt) · [在线演示](https://innovgame.github.io/meshquilt/) |

## 技术栈与目录

| 维度 | 选型 |
| --- | --- |
| 框架与构建 | Vite 8、React 19、TypeScript 5.9、Tailwind CSS v4（`@tailwindcss/vite`） |
| 3D 与动效 | Three.js（WebGL2 MSAA FBO + 自定义着色器）、GSAP（ScrollTrigger）、Lenis |
| 字体与图标 | Fontsource 自托管 Archivo Variable / Inter Variable / JetBrains Mono Variable、Lucide React |

```text
src/
├── App.tsx                 # 页面入口、路由与抽屉状态管理
├── components/
│   ├── hero3d/             # WebGL2 3D 舞台、自定义着色器、转台交互与 LabDock 遥测面板
│   ├── diagrams/           # 项目管线流程图
│   └── icons/              # 品牌标识与矢量图标
├── data/                   # 站点配置与可扩展项目元数据
└── styles/                 # 全局样式、双主题视觉 Token 与 HUD 样式
public/                     # 站点 Favicon 与第三方许可声明
.github/workflows/          # CI 校验与 GitHub Pages 自动部署
```

## 本地开发与部署

需要 Node.js 22+（使用 22.x 时建议 `>= 22.13`）与 pnpm 10+（推荐 `pnpm@10.33.0`）。

| 命令 | 用途 |
| --- | --- |
| `pnpm dev` | 启动 Vite 开发服务器 |
| `pnpm typecheck` | 运行 TypeScript 类型检查 |
| `pnpm build` | 检查类型并构建生产产物至 `dist/` |
| `pnpm preview` | 本地预览 `dist/` 构建产物（需先执行 `pnpm build`） |

### 部署方式

- **GitHub Pages**。在仓库 **Settings → Pages → Build and deployment** 中将来源设为 **GitHub Actions**。推送至 `master` 或手动触发工作流即可自动构建并发布 `dist/`。[部署工作流](.github/workflows/pages.yml)
- **其他静态托管**。运行 `pnpm build` 后将 `dist/` 上传至静态托管目录。[Vite 配置](vite.config.ts) 中启用了 `base: "./"`，可直接部署到域名根目录或子路径。

## 文档与变更

- [在线站点](https://innovgame.github.io/innovgame-site/)
- [更新日志](CHANGELOG.md)
- [版本发布（Releases）](https://github.com/Innovgame/innovgame-site/releases)
- [English README](README.en.md)

## 许可与第三方资源

- 本站源代码采用 [MIT 许可证](LICENSE) 开源，供学习与参考；个人身份标识与品牌归作者所有。
- Archivo、Inter 与 JetBrains Mono 字体采用 SIL Open Font License 1.1。[Inter](public/licenses/inter.txt) · [JetBrains Mono](public/licenses/jetbrains-mono.txt)
- 站内使用的 GitHub 标识来自 Octicons，采用 MIT 许可。[Octicons](public/licenses/octicons.txt)

---

橙子的技术小栈 · innovgame-site © 2026 Innovgame
