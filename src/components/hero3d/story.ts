import type { ProjectId } from "../../data/site";

export const chapters = [
  { id: "top", slot: "hero", label: "INTRO", title: "首页", start: 0, hold: 0, leave: 0.18, end: 0.25, center: 0.09 },
  { id: "projects", slot: "scan", label: "3MF", title: "fast-3mf-loader", start: 0.25, hold: 0.32, leave: 0.45, end: 0.52, center: 0.385 },
  { id: "meshquilt", slot: "quilt", label: "MQLT", title: "meshquilt", start: 0.52, hold: 0.59, leave: 0.73, end: 0.80, center: 0.66 },
  { id: "contact", slot: "contact", label: "WIRE", title: "联系", start: 0.80, hold: 0.87, leave: 1, end: 1, center: 0.935 },
] as const;
export type ChapterIndex = 0 | 1 | 2 | 3;
export type StoryJump = { from: ChapterIndex; to: ChapterIndex; mix: number };

export const modes = ["AUTO", "3MF", "MQLT", "WIRE"] as const;
export type DisplayMode = typeof modes[number];
export type SceneInput = {
  mode: DisplayMode;
  project: ProjectId | null;
  preview: ProjectId | null;
};

export type StoryFrame = {
  now: number;
  dt: number;
  progress: number;
  delta: number;
  chapter: ChapterIndex;
  reduced: boolean;
  jump?: StoryJump;
  opening: number;
};

export const modeLabels: Record<Exclude<DisplayMode, "AUTO">, string> = {
  "3MF": "3MF SCAN",
  MQLT: "MQLT QUILT",
  WIRE: "WIRE CAD",
};

export function projectChapter(project: ProjectId) {
  return project === "f3mf" ? chapters[1].id : chapters[2].id;
}

export function chapterIndex(progress: number): ChapterIndex {
  return progress >= chapters[3].start ? 3 :
    progress >= chapters[2].start ? 2 :
    progress >= chapters[1].start ? 1 : 0;
}

export function unit(value: number) {
  return Math.min(1, Math.max(0, value));
}

export function smoothRange(value: number, start: number, end: number) {
  const t = unit((value - start) / (end - start));
  return t * t * (3 - 2 * t);
}

export function panelOpacity(progress: number, index: ChapterIndex) {
  const { start, hold, leave, end } = chapters[index];
  if (progress < start || progress > end) return 0;
  if (progress < hold) return smoothRange(progress, start, hold);
  if (progress > leave) return 1 - smoothRange(progress, leave, end);
  return 1;
}
