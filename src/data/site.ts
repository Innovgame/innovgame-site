const owner = "橙子";
const subtitle = "的技术小栈";
const name = owner + subtitle;

export const site = {
  name,
  owner,
  subtitle,
  title: name + " — Web 3D 与全栈开源实验",
  year: 2026,
  bio: "写全栈代码，折腾浏览器端 3D 管线，也把 AI 当作日常主力工程搭档。",
  githubUrl: "https://github.com/Innovgame",
  tags: ["3MF 解析", "网格编解码", "MIT 开源"],
} as const;

export type PipelineStage = {
  label: string;
  shortLabel?: string;
  tone?: "signal" | "optional";
};

export type ProjectSceneMode = "3MF" | "MQLT" | "WIRE";
export type ProjectCameraPreset = { radius: number; elevation: number; yaw: number; fov: number };
export type Project = {
  id: string;
  code: string;
  subtitle: string;
  name: string;
  titleLines?: readonly [string, ...string[]];
  repository: string;
  githubUrl: string;
  demoUrl?: string;
  issuesUrl?: string;
  description: string;
  tags: readonly string[];
  license: string;
  language?: string;
  scene: {
    mode: ProjectSceneMode;
    calloutLabel?: string;
    camera: ProjectCameraPreset;
  };
  stages: readonly PipelineStage[];
  mechanisms: readonly { index: string; title: string; description: string }[];
};

export const projects: readonly Project[] = [
  {
    id: "f3mf",
    code: "3MF",
    subtitle: "浏览器端 3MF 流式解析库",
    name: "fast-3mf-loader",
    titleLines: ["fast-3mf", "-loader"],
    repository: "Innovgame/fast-3mf-loader",
    githubUrl: "https://github.com/Innovgame/fast-3mf-loader",
    demoUrl: "https://innovgame.github.io/fast-3mf-loader/",
    issuesUrl: "https://github.com/Innovgame/fast-3mf-loader/issues",
    description: "面向浏览器的 TypeScript 3MF 解析与 Three.js 构建库。内部以 SAX 流式解析压缩包，配合 Web Worker 并行分担大型零件解析，覆盖多对象、顶点色、纹理与 Production 跨模型引用，显著压低内存峰值。",
    tags: ["TypeScript", "Three.js", "3MF", "Web Workers"],
    license: "MIT",
    language: "TypeScript",
    scene: {
      mode: "3MF",
      calloutLabel: "SAX STREAM · LAYER CUT",
      camera: { radius: 5.4, elevation: 3, yaw: -16, fov: 28 },
    },
    stages: [
      { label: "3MF 压缩包" },
      { label: "SAX 流式解析", shortLabel: "SAX 流式" },
      { label: "Web Worker 并行", shortLabel: "Worker 并行", tone: "signal" },
      { label: "Three.js 构建", shortLabel: "Three.js" },
    ],
    mechanisms: [
      { index: "01", title: "SAX 流式解包解析", description: "通过 _rels/.rels 定位根模型，内部采用 SAX 风格流式读取 XML，避免整树常驻内存。" },
      { index: "02", title: "Web Worker 并行解析", description: "按多核线程并行解析 model parts，避免阻塞主线程并降低大型 3MF 内存压力。" },
      { index: "03", title: "完整装配 THREE.Group", description: "支持网格几何、顶点颜色组、纹理资源、组件实例及 Production path 跨文件引用。" },
    ],
  },
  {
    id: "mqlt",
    code: "MQLT",
    subtitle: "浏览器端分块网格编解码器",
    name: "meshquilt",
    repository: "Innovgame/meshquilt",
    githubUrl: "https://github.com/Innovgame/meshquilt",
    demoUrl: "https://innovgame.github.io/meshquilt/",
    issuesUrl: "https://github.com/Innovgame/meshquilt/issues",
    description: "面向类型化数组的 TypeScript 网格编解码器，根入口零运行时依赖。将大型三角网格切分为独立分块，共用同一套量化体积确保边界顶点严丝合缝，并支持 Worker 池并行 Draco 编解码后封装进 MQLT 容器。",
    tags: ["TypeScript", "3D Mesh Codec", "Draco", "Web Workers"],
    license: "MIT",
    language: "TypeScript",
    scene: {
      mode: "MQLT",
      calloutLabel: "CHUNK 04 · SHARED QUANTIZATION",
      camera: { radius: 6.2, elevation: 14, yaw: -48, fov: 44 },
    },
    stages: [
      { label: "三角网格" },
      { label: "独立分块" },
      { label: "共享量化体积", shortLabel: "共享量化", tone: "signal" },
      { label: "Draco Worker 池（可选）", shortLabel: "Draco 可选", tone: "optional" },
      { label: "MQLT 容器", shortLabel: "MQLT" },
    ],
    mechanisms: [
      { index: "01", title: "面向数组的独立分块", description: "支持 Uint16、Uint32 与无索引三角汤，根入口零运行时依赖，各分块可独立编解码。" },
      { index: "02", title: "共享量化体积不裂边", description: "位置、法线与 UV 沿用同一套量化网格，压缩拼接后边界顶点仍落在同一位置。" },
      { index: "03", title: "Worker 池 Draco → MQLT", description: "可注入外部 Draco 模块并在 Worker 池并行压缩，最终写入紧凑的 MQLT 容器。" },
    ],
  },
];

export const projectCount = String(projects.length).padStart(2, "0");

export function projectIndex(projectId: string) {
  return projects.findIndex(({ id }) => id === projectId);
}

export function projectSide(index: number) {
  return index % 2 === 0 ? "left" : "right";
}

export function projectHref(project: Project) {
  return "#/p/" + project.name;
}

export function projectAnchor(project: Project) {
  return "project-" + project.name;
}
