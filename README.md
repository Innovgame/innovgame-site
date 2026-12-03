<img src="public/favicon.svg" width="48" height="48" alt="橙子的技术小栈">

# 橙子的技术小栈 · innovgame-site

全栈开发者的个人网站与 Web 3D 开源作品集。

**简体中文** · [English](README.en.md)

[![CI（master）](https://github.com/Innovgame/innovgame-site/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/Innovgame/innovgame-site/actions/workflows/ci.yml)
[![MIT License](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

## 关于本站

首页以 GSAP ScrollTrigger 将滚动进度与 Three.js 互动 3D HUD 同步，依次呈现个人介绍、两个开源项目和联系方式。首幕支持拖拽旋转雕塑和点击切换模式。网站支持亮色与暗色主题切换，并尊重系统的 `prefers-reduced-motion` 设置。

- **[fast-3mf-loader](https://github.com/Innovgame/fast-3mf-loader)** 展示浏览器中的 3MF 处理流程，从 SAX 流式解析、Web Worker 处理到构建 Three.js 模型。
- **[meshquilt](https://github.com/Innovgame/meshquilt)** 展示三角网格如何独立分块、共享量化网格，并打包为支持可选 Draco Worker 的 MQLT 容器。

可以从首页打开两个项目的详情，查看各自的流程图和在线演示链接。

## 技术栈

- Vite 8、React 19（`react`、`react-dom`）和 TypeScript 5.9
- Tailwind CSS v4（通过 `@tailwindcss/vite` 集成）
- Three.js、GSAP（ScrollTrigger）和 Lucide React
- 通过 Fontsource 自托管 Inter、JetBrains Mono 和 Michroma

## 网站目录

```text
src/
├── App.tsx          # 页面入口、章节滚动和项目详情导航
├── components/      # 界面组件、3D 场景和项目流程图
├── data/            # 网站与项目资料
└── styles/          # 全局样式、主题变量和 HUD 样式
public/              # 站点图标和第三方许可声明
.github/workflows/   # CI 和 GitHub Pages 部署
```

## 本地开发

需要 Node.js 22 或更高版本，以及 pnpm 10 或更高版本。使用 Node.js 22 时，请选择 22.13 或更新的版本以满足构建依赖的要求。

```bash
pnpm install
pnpm dev
```

| 命令 | 用途 |
| --- | --- |
| `pnpm dev` | 启动 Vite 开发服务器 |
| `pnpm typecheck` | 运行 TypeScript 类型检查 |
| `pnpm build` | 检查类型并生成 `dist/` |
| `pnpm preview` | 在本地预览构建产物，先运行 `pnpm build` |

## 部署

- **GitHub Pages**。在仓库的 **Settings → Pages → Build and deployment** 中将来源选为 **GitHub Actions**。推送至 `master` 或手动运行工作流时，会构建并发布 `dist/`。[部署工作流](.github/workflows/pages.yml)
- **其他静态托管**。运行 `pnpm build`，将 `dist/` 中的内容上传至站点的发布目录。Vite 配置中的 `base: "./"` 让构建产物使用相对资源路径，可部署到域名根目录或子路径。[Vite 配置](vite.config.ts)

## 第三方资源与许可

- Inter、JetBrains Mono 和 Michroma 字体采用 SIL Open Font License 1.1。[Inter](public/licenses/inter.txt) · [JetBrains Mono](public/licenses/jetbrains-mono.txt) · [Michroma](public/licenses/michroma.txt)
- 网站使用的 GitHub 标记来自 Octicons，采用 MIT 许可。[Octicons](public/licenses/octicons.txt)

## 许可证

网站源代码以 MIT 许可开放，供学习与参考。个人身份标识和品牌归作者所有。[MIT 许可证](LICENSE)
