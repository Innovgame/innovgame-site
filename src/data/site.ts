const owner = "橙子";
const subtitle = "的技术小栈";
const name = owner + subtitle;

export const site = {
  name,
  owner,
  subtitle,
  title: name + " — 全栈开发者 & Web 3D 开源作品集",
  year: 2026,
  bio: "全栈开发者，热爱技术和新鲜事物，AI 重度用户。",
  githubUrl: "https://github.com/Innovgame",
  githubLabel: "github.com/Innovgame",
} as const;

export const focusAreas = [
  { id: 0, index: "01", label: "Web 3D 数据管线", description: "探索 3MF 解析、网格分块与共享量化编解码。" },
  { id: 1, index: "02", label: "TypeScript 工具库", description: "浏览器优先，精简依赖，用 Worker 并行处理。" },
  { id: 2, index: "03", label: "AI 辅助开发", description: "日常重度使用 Coding Agent，探索新的工程实践。" },
] as const;

export type PipelineStage = {
  label: string;
  shortLabel?: string;
  tone?: "signal" | "optional";
};

export const projects = [
  {
    id: "f3mf",
    index: "01",
    code: "3MF",
    subtitle: "3MF 解析器",
    name: "fast-3mf-loader",
    repository: "Innovgame/fast-3mf-loader",
    githubUrl: "https://github.com/Innovgame/fast-3mf-loader",
    demoUrl: "https://innovgame.github.io/fast-3mf-loader/",
    issuesUrl: "https://github.com/Innovgame/fast-3mf-loader/issues",
    description: "浏览器优先的 TypeScript 3MF 压缩包解析器与 Three.js 构建器，通过 SAX 流式解析与 Web Workers 降低大型 3D 模型内存占用。",
    tags: ["TypeScript", "Three.js", "3MF", "Web Workers"],
    license: "MIT",
    stages: [
      { label: "3MF 压缩包" },
      { label: "SAX 流式解析", shortLabel: "SAX 解析" },
      { label: "Web Worker", tone: "signal" },
      { label: "Three.js 构建", shortLabel: "Three.js" },
    ] satisfies PipelineStage[],
    mechanisms: [
      { index: "01", title: "SAX 流式解析", description: "逐段读取 3MF 模型 XML。" },
      { index: "02", title: "Web Workers 降内存", description: "在 Worker 中解析，降低大型模型的内存占用。" },
      { index: "03", title: "Three.js 构建器", description: "从解析结果构建 Three.js 模型。" },
    ],
  },
  {
    id: "mqlt",
    index: "02",
    code: "MQLT",
    subtitle: "网格编解码器",
    name: "meshquilt",
    repository: "Innovgame/meshquilt",
    githubUrl: "https://github.com/Innovgame/meshquilt",
    demoUrl: "https://innovgame.github.io/meshquilt/",
    issuesUrl: "https://github.com/Innovgame/meshquilt/issues",
    description: "面向数组的 TypeScript 网格编解码器，将三角网格拆分为独立分块、保持共享量化网格，并打包进支持可选 Draco Worker 的 MQLT 容器。",
    tags: ["TypeScript", "3D Mesh Codec", "Draco", "Web Workers"],
    license: "MIT",
    stages: [
      { label: "三角网格" },
      { label: "独立分块" },
      { label: "共享量化", tone: "signal" },
      { label: "Draco Worker（可选）", shortLabel: "Draco 可选", tone: "optional" },
      { label: "MQLT" },
    ] satisfies PipelineStage[],
    mechanisms: [
      { index: "01", title: "独立分块", description: "将三角网格切分为可独立编解码的块。" },
      { index: "02", title: "共享量化网格", description: "各分块沿用同一套量化网格。" },
      { index: "03", title: "可选 Draco Worker → MQLT 容器", description: "可在 Worker 内进行 Draco 编码，分块打包进 MQLT。" },
    ],
  },
] as const;

export type Project = (typeof projects)[number];
export type ProjectId = Project["id"];

export const projectById = {
  f3mf: projects[0],
  mqlt: projects[1],
} satisfies Record<ProjectId, Project>;

export const projectCount = String(projects.length).padStart(2, "0");

export function projectHref(project: Project) {
  return "#/p/" + project.name;
}

export function projectAnchor(project: Project) {
  return "project-" + project.name;
}
