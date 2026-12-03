import type { ProjectId } from "../../data/site";

export const chapters = [
  { id: "top", label: "INTRO", title: "首页", start: 0, hold: 0, leave: 0.18, end: 0.25, center: 0.09, cameraIn: 0, cameraOut: 0.04 },
  { id: "projects", label: "3MF", title: "fast-3mf-loader", start: 0.25, hold: 0.32, leave: 0.45, end: 0.52, center: 0.385, cameraIn: 0.33, cameraOut: 0.41 },
  { id: "meshquilt", label: "MQLT", title: "meshquilt", start: 0.52, hold: 0.59, leave: 0.73, end: 0.80, center: 0.66, cameraIn: 0.61, cameraOut: 0.69 },
  { id: "contact", label: "WIRE", title: "联系", start: 0.80, hold: 0.87, leave: 1, end: 1, center: 0.935, cameraIn: 0.96, cameraOut: 1 },
] as const;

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
  chapter: number;
  reduced: boolean;
  jumping: boolean;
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

export function chapterIndex(progress: number) {
  return progress >= chapters[3].start ? 3 :
    progress >= chapters[2].start ? 2 :
    progress >= chapters[1].start ? 1 : 0;
}

export function unit(value: number) {
  return Math.min(1, Math.max(0, value));
}

export function panelReveal(progress: number, chapter: typeof chapters[number], delay = 0) {
  if (progress >= chapter.hold) return 1;
  const start = chapter.start + delay;
  return 1 - (1 - unit((progress - start) / (chapter.hold - start))) ** 3;
}
