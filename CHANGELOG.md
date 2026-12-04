# 更新日志

本文件记录 innovgame-site 面向访问者与维护者的重要变更，不逐条复制 Git 提交。编排遵循
[Keep a Changelog 1.1.0](https://keepachangelog.com/zh-CN/1.1.0/)，版本编号遵循
[语义化版本 2.0.0](https://semver.org/lang/zh-CN/)。

正式发行条目使用 `## [版本号] - YYYY-MM-DD`，日期为实际发布日期。

<a id="unreleased"></a>

## [Unreleased]

<a id="version-020"></a>

## [0.2.0] - 2026-12-04

围绕 3D 渲染品质、双主题工程 HUD 与 `fast-3mf-loader` / `meshquilt` 核心性能可视化实验室完成首轮功能发行。

### Added

- 新增 **3MF Stream Lab** 交互式 3D 性能实验室：支持 `SAX + 4-Worker` 与 `DOM 单线程` 单次解析 A/B 对比，实时展示解析耗时、峰值内存水位条、受控 6 FPS 虚拟卡顿与切回 SAX 即时恢复 60 FPS，并支持 8 分件两波渐进构建、未解析线框虚影、拆解视图与点击单件检视。
- 新增 **MQLT Quant Lab** 交互式 3D 性能实验室：支持 4-Worker 分块并行突发解码回放、`4b / 6b / 8b / 10b` 四档 GPU 实时顶点量化（基于逐位一致的共享 `aShellPos` 与面法线）、体积压缩率仪表（默认 `6b`：`68.4 MB → 4.2 MB`），以及共享量化零缝拼接与独立量化裂边实时对照。
- 新增双主题 `LabDock` 实时遥测仪表盘：采用零 React 重渲染的直写 DOM 更新机制，覆盖桌面、平板与移动端无遮挡自适应排布、键盘导航及减少动态效果模式下的静态阶段切换。
- 新增 1px 校准准星开场加载器与解耦 3D 场景揭示过渡，提升首屏加载与入场衔接体验。
- 新增开源工程化基础设施：MIT 许可证（`LICENSE`）、英文说明文档（`README.en.md`）、GitHub Actions 类型检查/构建与 GitHub Pages 自动部署工作流（`.github/workflows/ci.yml`、`pages.yml`）、`.editorconfig`、`.gitattributes` 以及独立 `pnpm typecheck` 脚本。

### Changed

- 重构四幕平滑滚动 HUD（接入 Lenis）与可扩展项目卡片架构，引入亮色 3D 工作室场景并统一双主题视觉 Token（亮色画布 `#E6E9EE`）、顶部导航激活指示、抽屉吸顶标题栏及站点地址快捷复制。
- 升级 3D 舞台渲染管线与交互体验：启用 WebGL2 MSAA FBO、HDR/后处理优雅降级与自适应帧率保护；优化合金高光抗锯齿、晶体视差折射、CNC 云台倒角及共面 3MF/MQLT/WIRE 模式；增强弹性转台限位、平滑视角复位、抽屉框阻尼、智能穿透点击与实测标注引线。
- 将品牌标识与 Favicon 替换为 Sliced Core Orange 图标，扩充中文 `README.md` 的站点介绍、开发部署及第三方许可信息，并完善 `.gitignore` 与 `package.json` 元数据。

### Fixed

- 移除亮色 3D 场景切换时干扰画面的斜向橙色过渡擦除线。
- 采用容器宽度自适应字号保持项目卡片标题单行显示，并修复横屏下 `ProjectDiagram` 布局问题。
- 统一 `CalloutPin` 与 `LabDock` 的分块体积 KB 换算口径，并补全裂边状态读数与空值保护。

### Removed

- 移除与站点无关的 3D 打印支架生成脚本（`scripts/`）、模型导出文件（`exports/`）及未使用的占位图标（`assets/icon.svg`）。
- 移除 3D 主舞台背景及静态回退中的巨幅「橙子」背景字样。

<a id="version-010"></a>

## [0.1.0] - 2026-12-03

初始仓库基线，汇总至提交 [`3a01f5a`][baseline]。

### Added

- 初始化仓库，包含基础说明文档与图标。[`d5d4782`][initial]
- 引入初版 `innovgame-portfolio` Web 应用及 3D 打印支架导出脚本与模型。[`059d11c`][portfolio]

### Changed

- 将项目更名为 `innovgame-site`，并升级为「橙子的技术小栈」四幕 GSAP + Three.js 3D HUD 作品集站点。[`3a01f5a`][baseline]

[Unreleased]: https://github.com/Innovgame/innovgame-site/compare/v0.2.0...master
[0.2.0]: https://github.com/Innovgame/innovgame-site/compare/3a01f5a...v0.2.0
[0.1.0]: https://github.com/Innovgame/innovgame-site/tree/3a01f5a
[initial]: https://github.com/Innovgame/innovgame-site/commit/d5d4782
[portfolio]: https://github.com/Innovgame/innovgame-site/commit/059d11c
[baseline]: https://github.com/Innovgame/innovgame-site/commit/3a01f5a
