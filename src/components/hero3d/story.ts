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
export type QuantBits = 4 | 6 | 8 | 10;
export type QuantMode = "shared" | "per-chunk";
export type F3mfEngine = "sax" | "dom";
export type F3mfReducedStage = "mid" | "done";

export type F3mfDemoState = {
  engine: F3mfEngine;
  shading: "alloy" | "vertex";
  runId: number;
  reducedStage: F3mfReducedStage;
  selectedPart: number | null;
};

export type MqltDemoState = {
  split: number;
  bits: QuantBits;
  quantMode: QuantMode;
  decodeRunId: number;
  selectedChunk: number;
};

export function defaultF3mfDemo(reduced: boolean): F3mfDemoState {
  return { engine: "sax", shading: "alloy", runId: 1, reducedStage: reduced ? "mid" : "done", selectedPart: null };
}

export const defaultMqltDemo: Readonly<MqltDemoState> = {
  split: 0, bits: 6, quantMode: "shared", decodeRunId: 1, selectedChunk: 3,
};

export const f3mfBench = {
  rawMb: 148,
  trisLabel: "1.2M",
  maxMemoryMb: 480,
  sax: { durationMs: 1600, benchSec: 0.38, peakMb: 72 },
  dom: { durationMs: 3600, benchSec: 1.84, peakMb: 418 },
} as const;

export const mqltBenchRawMb = 68.4;
export const mqltPresets: Record<QuantBits, { sizeMb: number; savedPct: number; ratio: number; decodeMs: number }> = {
  4:  { sizeMb: 2.6,  savedPct: 96.2, ratio: 26.3, decodeMs: 118 },
  6:  { sizeMb: 4.2,  savedPct: 93.9, ratio: 16.3, decodeMs: 142 },
  8:  { sizeMb: 6.8,  savedPct: 90.1, ratio: 10.1, decodeMs: 168 },
  10: { sizeMb: 10.9, savedPct: 84.1, ratio: 6.3,  decodeMs: 204 },
};

export type SceneInput = {
  mode: DisplayMode;
  project: string | null;
  f3mf: F3mfDemoState;
  mqlt: MqltDemoState;
};

export type StageTelemetry = {
  f3mfEngine: F3mfEngine;
  f3mfProgress: number;
  f3mfPercent: number;
  f3mfParsedParts: number;
  f3mfElapsedSec: number;
  f3mfMemoryMb: number;
  f3mfFps: number;
  f3mfBlocked: boolean;
  f3mfWorkers: readonly [boolean, boolean, boolean, boolean];
  mqltDecoding: boolean;
  mqltDecodedCount: number;
  mqltElapsedMs: number;
  mqltWorkers: readonly [boolean, boolean, boolean, boolean];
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
