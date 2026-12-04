import { projectAnchor, projectHref, projectIndex, projects } from "../../data/site";
import type { Project } from "../../data/site";
import type { StageBox, StagePosition } from "./stageLayout";

type ProjectChapter = { id: string; slot: string; label: string; title: string; kind: "project"; project: Project };
type Chapter = ProjectChapter | { id: string; slot: string; label: string; title: string; kind: "hero" | "closing" };

export const projectChapters = projects.map((project, index): ProjectChapter => ({
  id: index === 0 ? "projects" : project.id,
  slot: "project-" + project.id,
  label: project.code,
  title: project.name,
  kind: "project",
  project,
}));

export const chapters: readonly Chapter[] = [
  { id: "top", slot: "hero", label: "INTRO", title: "首页", kind: "hero" },
  ...projectChapters,
  { id: "about", slot: "contact", label: "WIRE", title: "关于", kind: "closing" },
];
export const closingChapterIndex = chapters.length - 1;
export const chapterCountLabel = String(chapters.length).padStart(2, "0");
export type ChapterIndex = number;
export type StoryJump = { from: ChapterIndex; to: ChapterIndex; mix: number };

export const modes = ["AUTO", "3MF", "MQLT", "WIRE"] as const;
export type DisplayMode = typeof modes[number];
export type QuantBits = 4 | 5 | 6 | 8 | 10;
export type QuantMode = "shared" | "per-chunk";

export type F3mfDemoState = {
  progress: number;
  playing: boolean;
  shading: "alloy" | "vertex";
  explode: boolean;
  selectedPart: number | null;
};

export type MqltDemoState = {
  split: number;
  bits: QuantBits;
  quantMode: QuantMode;
  selectedChunk: number;
};

export function defaultF3mfDemo(reduced: boolean): F3mfDemoState {
  return { progress: 0.62, playing: !reduced, shading: "alloy", explode: false, selectedPart: null };
}

export const defaultMqltDemo: Readonly<MqltDemoState> = {
  split: 0.38, bits: 5, quantMode: "shared", selectedChunk: 3,
};

export type SceneInput = {
  mode: DisplayMode;
  project: string | null;
  f3mf: F3mfDemoState;
  mqlt: MqltDemoState;
};

export type StageTelemetry = {
  f3mfProgress: number;
  f3mfPercent: number;
  f3mfParsedParts: number;
};

export type StageStats = {
  revision: string;
  triangles: number;
  vertices: number;
  chunks: number;
  chunkTriangles: readonly number[];
};
export type StoryFrame = StagePosition & {
  now: number;
  dt: number;
  progress: number;
  delta: number;
  scroll: number;
  vh: number;
  mobile: boolean;
  reduced: boolean;
  opening: number;
  drawerBox: StageBox | null;
};

export const modeLabels: Record<Exclude<DisplayMode, "AUTO">, string> = {
  "3MF": "3MF SCAN",
  MQLT: "MQLT QUILT",
  WIRE: "WIRE CAD",
};

export function projectChapterIndex(projectId: string): ChapterIndex {
  const index = projectIndex(projectId);
  return index < 0 ? -1 : index + 1;
}

export function chapterMode(chapter: Chapter): DisplayMode {
  if (chapter.kind === "project") return chapter.project.scene.mode;
  return chapter.kind === "closing" ? "WIRE" : "AUTO";
}

export function chapterForHash(hash: string, includeDrawer = false): number {
  if (hash === "#contact") return closingChapterIndex;
  const chapter = chapters.findIndex(({ id }) => hash === "#" + id);
  if (chapter >= 0) return chapter;
  const project = projects.find((entry) =>
    hash === "#" + entry.id || hash === "#" + entry.name || hash === "#" + projectAnchor(entry) ||
    (includeDrawer && hash === projectHref(entry)),
  );
  return project ? projectChapterIndex(project.id) : -1;
}

export function unit(value: number) {
  return Math.min(1, Math.max(0, value));
}

export function smoothRange(value: number, start: number, end: number) {
  const t = unit((value - start) / Math.max(.0001, end - start));
  return t * t * (3 - 2 * t);
}
