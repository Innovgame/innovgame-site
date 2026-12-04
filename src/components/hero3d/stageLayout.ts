import { chapters, closingChapterIndex, projectChapterIndex, smoothRange, unit } from "./story";
import type { ChapterIndex, StoryJump } from "./story";

export type StageBox = { left: number; right: number; top: number; bottom: number };
export type StagePosition = {
  box: StageBox;
  chapter: ChapterIndex;
  coordinate: number;
  jumpWeights?: readonly number[];
  hold: number;
  transition?: StoryJump;
};

type Act = { anchor: number; copy: StageBox; box: StageBox };
type Transition = { from: ChapterIndex; to: ChapterIndex; start: number; end: number; compact: boolean };
type FadeUnit = { node: HTMLElement; top: number; bottom: number; opacity: string; cut: string };

const mobileQuery = "(width < 768px), (768px <= width < 1024px) and (orientation: portrait)";
const mixNumber = (from: number, to: number, mix: number) => from + (to - from) * mix;

function mixBoxes(from: StageBox, to: StageBox, mix: number): StageBox {
  return {
    left: mixNumber(from.left, to.left, mix),
    right: mixNumber(from.right, to.right, mix),
    top: mixNumber(from.top, to.top, mix),
    bottom: mixNumber(from.bottom, to.bottom, mix),
  };
}

function insetBox(box: StageBox, amount: number): StageBox {
  const x = (box.right - box.left) * amount / 2;
  const y = (box.bottom - box.top) * amount / 2;
  return { left: box.left + x, right: box.right - x, top: box.top + y, bottom: box.bottom - y };
}

function stationary(act: Act, chapter: ChapterIndex, hold: number): StagePosition {
  return { box: act.box, chapter, coordinate: chapter, hold };
}

export function blendPositions(from: StagePosition, to: StagePosition, mix: number, inset = 0, direct = false): StagePosition {
  const eased = smoothRange(mix, 0, 1);
  const weightAt = (position: StagePosition, index: number) =>
    position.jumpWeights?.[index] ?? Math.max(0, 1 - Math.abs(position.coordinate - index));
  return {
    box: insetBox(mixBoxes(from.box, to.box, eased), inset * Math.sin(Math.PI * eased)),
    chapter: mix < .5 ? from.chapter : to.chapter,
    coordinate: mixNumber(from.coordinate, to.coordinate, eased),
    jumpWeights: direct ? chapters.map((_, index) => mixNumber(weightAt(from, index), weightAt(to, index), eased)) : undefined,
    hold: mixNumber(from.hold, to.hold, eased),
    transition: { from: from.chapter, to: to.chapter, mix },
  };
}

export function createStageLayout(root: HTMLElement) {
  const panels = Array.from(root.querySelectorAll<HTMLElement>("[data-story-act]"));
  const slots = panels.map((panel) => panel.querySelector<HTMLElement>("[data-slot]")!);
  const copies = panels.map((panel) => panel.querySelector<HTMLElement>("[data-story-copy]")!);
  const drawer = document.querySelector<HTMLDialogElement>(".project-drawer");
  const fadeNodes = Array.from(root.querySelectorAll<HTMLElement>("[data-fade-unit]"));
  const probe = document.createElement("div");
  probe.setAttribute("aria-hidden", "true");
  Object.assign(probe.style, { position: "fixed", height: "100svh", width: "0", pointerEvents: "none", visibility: "hidden" });
  root.append(probe);

  let acts: Act[] = [];
  let transitions: Transition[] = [];
  let fades: FadeUnit[] = [];
  let vh = 1;
  let range = 1;
  let mobile = false;
  let drawerBox: StageBox | null = null;

  function measure() {
    const previousMobile = mobile;
    mobile = window.matchMedia(mobileQuery).matches;
    vh = Math.max(1, probe.getBoundingClientRect().height);
    range = Math.max(1, document.documentElement.scrollHeight - document.documentElement.clientHeight);
    const scroll = window.scrollY;
    acts = panels.map((panel, index) => {
      const rect = panel.getBoundingClientRect();
      const slot = slots[index].getBoundingClientRect();
      const copy = copies[index].getBoundingClientRect();
      const top = slot.top - rect.top;
      const bottom = Math.max(top, Math.min(vh, slot.bottom - rect.top));
      return {
        anchor: Math.min(range, Math.max(0, rect.top + scroll)),
        copy: { left: copy.left, right: copy.right, top: copy.top + scroll, bottom: copy.bottom + scroll },
        box: { left: slot.left, right: slot.right, top, bottom },
      };
    });

    transitions = acts.slice(0, -1).map((act, index) => {
      const next = acts[index + 1];
      let start = act.copy.bottom - Math.min(act.box.top, next.box.top);
      let end = next.copy.top - Math.max(act.box.bottom, next.box.bottom);
      const compact = end - start < .2 * vh;
      if (compact) {
        const midpoint = (start + end) / 2;
        start = midpoint - .1 * vh;
        end = midpoint + .1 * vh;
      }
      return { from: index, to: index + 1, start, end, compact };
    });

    // Keep degenerate intervals in order even if viewport restrictions compress the layout.
    for (let index = 1; index < transitions.length; index++) {
      const previous = transitions[index - 1];
      const current = transitions[index];
      if (current.start < previous.end) {
        const boundary = (current.start + previous.end) / 2;
        previous.end = Math.max(previous.start + 1, boundary);
        current.start = previous.end;
        current.end = Math.max(current.start + 1, current.end);
        previous.compact = current.compact = true;
      }
    }

    if (mobile) {
      fades = fadeNodes.map((node) => {
        const rect = node.getBoundingClientRect();
        return { node, top: rect.top + scroll, bottom: rect.bottom + scroll, opacity: "", cut: "" };
      });
    } else if (previousMobile) {
      fades = [];
      for (const node of fadeNodes) {
        node.style.removeProperty("--band-opacity");
        node.style.removeProperty("--band-cut");
        node.removeAttribute("data-band-hidden");
      }
    }

    drawerBox = null;
    const drawerChapter = drawer?.dataset.project ? projectChapterIndex(drawer.dataset.project) : -1;
    if (drawer?.open && drawerChapter >= 0) {
      const onLeft = drawer.dataset.side !== "right";
      const slot = acts[drawerChapter].box;
      if (mobile) {
        const bottom = Math.max(slot.top, Math.min(slot.bottom, drawer.offsetTop - 8));
        drawerBox = { ...slot, bottom };
      } else if (onLeft) {
        drawerBox = { ...slot, left: Math.min(slot.right, Math.max(slot.left, drawer.offsetLeft + drawer.offsetWidth + 12)) };
      } else {
        drawerBox = { ...slot, right: Math.max(slot.left, Math.min(slot.right, drawer.offsetLeft - 12)) };
      }
    }
  }

  function keepClear(position: StagePosition, scroll: number) {
    if (mobile) return position; // The mobile band masks the moving copy at its edge.
    const { box } = position;
    const halfWidth = Math.max(1, (box.right - box.left) / 2);
    const halfHeight = Math.max(1, (box.bottom - box.top) / 2);
    const x = (box.left + box.right) / 2;
    const y = (box.top + box.bottom) / 2;
    let scale = 1;
    for (const { copy } of acts) {
      const dx = Math.max(0, copy.left - x, x - copy.right);
      const dy = Math.max(0, copy.top - scroll - y, y - (copy.bottom - scroll));
      scale = Math.min(scale, Math.max(dx / halfWidth, dy / halfHeight));
    }
    // Constrain the size without changing the center or reversing the flight.
    return scale < 1 ? { ...position, box: insetBox(box, 1 - scale) } : position;
  }

  function sample(scroll: number, reduced: boolean, resizingChapter?: ChapterIndex): StagePosition {
    if (resizingChapter !== undefined) return stationary(acts[resizingChapter], resizingChapter, .5);
    for (const { from, to, start, end, compact } of transitions) {
      if (scroll < start) {
        const previous = from === 0 ? 0 : transitions[from - 1].end;
        return stationary(acts[from], from, unit((scroll - previous) / Math.max(1, start - previous)));
      }
      if (scroll < end) {
        const t = unit((scroll - start) / Math.max(1, end - start));
        const a = stationary(acts[from], from, 1);
        const b = stationary(acts[to], to, 0);
        if (reduced) return t < .5 ? a : b;
        const position = blendPositions(a, b, t, compact ? .18 : mobile ? .1 : 0);
        return compact ? keepClear(position, scroll) : position;
      }
    }
    const previous = transitions[transitions.length - 1].end;
    return stationary(acts[closingChapterIndex], closingChapterIndex, unit((scroll - previous) / Math.max(1, range - previous)));
  }

  function fadeCopy(scroll: number, reduced: boolean) {
    if (!mobile) return;
    const bandBottom = acts[closingChapterIndex].box.bottom;
    for (const fade of fades) {
      const distance = fade.bottom - scroll - bandBottom;
      const opacity = reduced ? Number(distance > 0) : unit(distance / 48);
      // The top of a partly covered unit is clipped to the band's edge.
      const cut = Math.max(0, Math.min(fade.bottom - fade.top, bandBottom + scroll - fade.top));
      const opacityValue = opacity.toFixed(3);
      const cutValue = cut.toFixed(1) + "px";
      if (fade.opacity !== opacityValue) {
        fade.opacity = opacityValue;
        fade.node.style.setProperty("--band-opacity", opacityValue);
        fade.node.toggleAttribute("data-band-hidden", opacity === 0);
      }
      if (fade.cut !== cutValue) {
        fade.cut = cutValue;
        fade.node.style.setProperty("--band-cut", cutValue);
      }
    }
  }

  measure();
  return {
    measure, sample, fadeCopy,
    get vh() { return vh; },
    get range() { return range; },
    get mobile() { return mobile; },
    get drawerBox() { return drawerBox; },
    target(index: number) { return acts[index].anchor; },
    dispose() { probe.remove(); },
  };
}
