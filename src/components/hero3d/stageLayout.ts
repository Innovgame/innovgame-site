import { chapters, panelOpacity, projectChapter, smoothRange, unit } from "./story";
import type { ChapterIndex, SceneInput, StoryFrame } from "./story";

export type StageBox = { left: number; right: number; top: number; bottom: number };

function mixBoxes(from: StageBox, to: StageBox, mix: number): StageBox {
  return {
    left: from.left + (to.left - from.left) * mix,
    right: from.right + (to.right - from.right) * mix,
    top: from.top + (to.top - from.top) * mix,
    bottom: from.bottom + (to.bottom - from.bottom) * mix,
  };
}

function intersection(from: StageBox, to: StageBox): StageBox {
  const left = Math.max(from.left, to.left);
  const right = Math.min(from.right, to.right);
  const top = Math.max(from.top, to.top);
  const bottom = Math.min(from.bottom, to.bottom);
  return {
    left: Math.min(left, (left + right) / 2),
    right: Math.max(right, (left + right) / 2),
    top: Math.min(top, (top + bottom) / 2),
    bottom: Math.max(bottom, (top + bottom) / 2),
  };
}

export function createStageLayout(root: HTMLElement) {
  const slots = chapters.map(({ slot }) => root.querySelector<HTMLElement>(`[data-slot="${slot}"]`)!);
  const wordSlot = root.querySelector<HTMLElement>('[data-slot="word"]')!;
  const drawer = root.parentElement?.querySelector<HTMLDialogElement>(".project-drawer");
  const read = (chapter: ChapterIndex) => slots[chapter].getBoundingClientRect();

  return (frame: StoryFrame, project: SceneInput["project"]) => {
    let transition = frame.jump;
    if (!frame.reduced && !transition) {
      const next = ([1, 2, 3] as const).find((index) => Math.abs(frame.progress - chapters[index].start) < .039);
      if (next) {
        const boundary = chapters[next].start;
        transition = { from: (next - 1) as ChapterIndex, to: next, mix: unit((frame.progress - boundary + .039) / .078) };
      }
    }

    let sculpture: StageBox;
    if (project && drawer?.open) {
      const onLeft = projectChapter(project) === "projects";
      const slot = read(onLeft ? 1 : 2);
      const edge = drawer.getBoundingClientRect();
      sculpture = { left: slot.left, right: slot.right, top: slot.top, bottom: slot.bottom };
      if (window.innerWidth < 768) {
        sculpture.bottom = Math.max(slot.top, Math.min(slot.bottom, edge.top - 9));
      } else if (onLeft) {
        sculpture.left = Math.min(slot.right, Math.max(slot.left, edge.right + 12));
      } else {
        sculpture.right = Math.max(slot.left, Math.min(slot.right, edge.left - 12));
      }
    } else if (transition) {
      const from = read(transition.from);
      const to = read(transition.to);
      // Stay inside the outgoing slot until its copy has faded. The overlap
      // is also safe for the incoming copy during the second half of the move.
      const overlap = intersection(from, to);
      sculpture = transition.mix < .5
        ? mixBoxes(from, overlap, smoothRange(transition.mix, 0, .5))
        : mixBoxes(overlap, to, smoothRange(transition.mix, .5, 1));
    } else {
      sculpture = read(frame.chapter);
    }

    let wordOpacity = Number(frame.chapter === 0);
    if (!frame.reduced) {
      wordOpacity = frame.jump
        ? frame.jump.from === 0 ? 1 - smoothRange(frame.jump.mix, 0, .49)
          : frame.jump.to === 0 ? smoothRange(frame.jump.mix, .51, 1) : 0
        : panelOpacity(frame.progress, 0);
    }
    return { sculpture, word: wordSlot.getBoundingClientRect(), wordOpacity: project ? 0 : wordOpacity };
  };
}

export function wordWidth(box: StageBox) {
  return Math.max(0, Math.min(box.right - box.left, (box.bottom - box.top) * 2));
}
