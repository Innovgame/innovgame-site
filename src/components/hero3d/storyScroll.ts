import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { chapterIndex, chapters, panelOpacity, smoothRange, unit } from "./story";
import type { ChapterIndex, StoryFrame, StoryJump } from "./story";

gsap.registerPlugin(ScrollTrigger);

const formatCount = new Intl.NumberFormat("en-US");
const settle = 0.0001;

export type StoryController = ReturnType<typeof attachStory>;

export function attachStory(root: HTMLElement, initialChapter: number, readout: HTMLElement) {
  const panels = Array.from(root.querySelectorAll<HTMLElement>("[data-story-act]"));
  const track = root.querySelector<HTMLElement>(".story-track")!;
  const hint = root.querySelector<HTMLElement>(".scroll-hint")!;
  const events = new AbortController();
  const { signal } = events;
  const listeners = new Set<(frame: StoryFrame) => void>();
  let range = 1;
  let reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function measure() {
    range = Math.max(1, root.offsetHeight - document.documentElement.clientHeight);
    track.style.height = range + "px";
  }

  function scrollPosition(index: number, center = false) {
    return index === 0 && !center ? 0 : chapters[index].center;
  }

  measure();
  if (initialChapter >= 0) window.scrollTo({ top: scrollPosition(initialChapter) * range, behavior: "instant" });
  let target = unit(window.scrollY / range);
  let progress = target;
  let renderedProgress = NaN;
  let renderedJump: typeof jump;
  let renderedReduced: boolean | undefined;
  let request: number | undefined;
  let lastTime = 0;
  let disposed = false;
  let jump: { start: number; destination: number; from: ChapterIndex; to: ChapterIndex; opacity: number } | undefined;

  let introEligible = !reduced && window.scrollY < 10;
  const opening = { value: introEligible ? 0 : 1 };
  let openingTimeline: gsap.core.Timeline | undefined;
  let introTimer: number | undefined;
  let triangles: number | undefined;
  let context: gsap.Context | undefined;

  function invalidate() {
    if (request === undefined && !disposed && !document.hidden) request = requestAnimationFrame(tick);
  }

  function revealIntroCopy() {
    window.clearTimeout(introTimer);
    root.removeAttribute("data-intro");
  }

  if (introEligible) {
    root.setAttribute("data-intro", "pending");
    introTimer = window.setTimeout(revealIntroCopy, 1200);
  }

  function finishIntro() {
    introEligible = false;
    revealIntroCopy();
    const timeline = openingTimeline;
    openingTimeline = undefined;
    timeline?.revert();
    opening.value = 1;
    if (triangles !== undefined) readout.textContent = formatCount.format(triangles);
    invalidate();
  }

  function paintPanels(chapter: ChapterIndex, transition: StoryJump | undefined) {
    if (renderedProgress === progress && renderedJump === jump && renderedReduced === reduced) return;
    panels.forEach((panel, index) => {
      let opacity = panelOpacity(progress, index as ChapterIndex);
      if (jump && transition) {
        const { from, to, mix } = transition;
        opacity = index === from ? jump.opacity * (1 - smoothRange(mix, 0, .49)) :
          index === to ? smoothRange(mix, .51, 1) : 0;
      }
      if (reduced) opacity = Number(index === chapter);
      panel.style.opacity = opacity.toFixed(4);

      const exiting = transition ? index === transition.from : progress > chapters[index].leave;
      const offset = reduced ? 0 : (1 - opacity) * (exiting ? -8 : 8);
      panel.style.setProperty("--panel-offset", offset.toFixed(2) + "px");
      const interactive = opacity > .5;
      if (panel.hasAttribute("data-interactive") !== interactive) panel.toggleAttribute("data-interactive", interactive);
    });
    renderedProgress = progress;
    renderedJump = jump;
    renderedReduced = reduced;
  }

  function tick(now: number) {
    request = undefined;
    const dt = lastTime ? Math.min((now - lastTime) / 1000, .1) : 1 / 60;
    lastTime = now;
    const previous = progress;
    progress = reduced || Math.abs(target - progress) < settle
      ? target
      : target + (progress - target) * Math.exp(-7 * dt);
    if (jump && progress === target && Math.abs(target - jump.destination) < .002) jump = undefined;

    const transition = jump && {
      from: jump.from, to: jump.to, mix: unit((progress - jump.start) / (jump.destination - jump.start)),
    };
    const chapter = transition ? (transition.mix < .5 ? transition.from : transition.to) : chapterIndex(progress);
    paintPanels(chapter, transition);
    if (hint.hasAttribute("data-visible") !== (progress <= .008)) hint.toggleAttribute("data-visible", progress <= .008);
    const state = { now, dt, progress, delta: progress - previous, chapter, reduced, jump: transition, opening: opening.value };
    for (const listener of listeners) listener(state);
    if (progress !== target || openingTimeline) invalidate();
  }

  function syncScroll(position = unit(window.scrollY / range)) {
    target = position;
    if (window.scrollY >= 10 && introEligible) finishIntro();
    invalidate();
  }

  function goTo(index: number, center = false) {
    const destination = scrollPosition(index, center);
    const from = chapterIndex(progress);
    jump = !reduced && Math.abs(destination - progress) > .3
      ? { start: progress, destination, from, to: index as ChapterIndex, opacity: panelOpacity(progress, from) }
      : undefined;
    finishIntro();
    window.scrollTo({ top: destination * range, behavior: reduced ? "instant" : "smooth" });
    syncScroll();
  }

  function endJump() {
    syncScroll();
    if (jump && Math.abs(target - jump.destination) > .002) {
      jump = undefined;
      invalidate();
    }
  }

  document.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = (event.target as Element | null)?.closest<HTMLAnchorElement>('a[href^="#"]');
    const href = anchor?.getAttribute("href");
    const index = chapters.findIndex(({ id }) => href === "#" + id);
    if (index < 0) return;
    event.preventDefault();
    if (window.location.hash !== href) history.pushState(null, "", href);
    goTo(index);
  }, { signal });

  root.addEventListener("focusin", (event) => {
    const panel = (event.target as Element).closest<HTMLElement>("[data-story-act]");
    if (!panel) return;
    if (introEligible) finishIntro();
    const index = panels.indexOf(panel);
    if (!panel.hasAttribute("data-interactive") && jump?.to !== index) goTo(index, true);
  }, { signal });

  window.addEventListener("scrollend", endJump, { signal });
  window.addEventListener("wheel", endJump, { signal, passive: true });
  window.addEventListener("touchstart", endJump, { signal, passive: true });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (request !== undefined) cancelAnimationFrame(request);
      request = undefined;
      lastTime = 0;
    } else {
      syncScroll();
    }
  }, { signal });

  paintPanels(chapterIndex(progress), undefined);
  invalidate();

  return {
    root,
    goTo,
    invalidate,
    connectScroll(scope: gsap.Context) {
      context = scope;
      // Sticky layout pins the scene while ScrollTrigger samples native scroll.
      ScrollTrigger.create({
        trigger: root,
        start: "top top",
        end: () => { measure(); return "+=" + range; },
        onUpdate: (trigger) => syncScroll(trigger.progress),
        onRefresh: (trigger) => syncScroll(trigger.progress),
      });
    },
    setReduced(value: boolean) {
      reduced = value;
      if (reduced) {
        finishIntro();
        if (jump) window.scrollTo({ top: jump.destination * range, behavior: "instant" });
        jump = undefined;
        syncScroll();
      }
      invalidate();
    },
    subscribe(listener: (frame: StoryFrame) => void) {
      listeners.add(listener);
      invalidate();
      return () => { listeners.delete(listener); };
    },
    beginIntro(total: number) {
      triangles = total;
      readout.parentElement?.setAttribute("data-ready", "");
      if (!context || !introEligible || reduced || window.scrollY >= 10) {
        finishIntro();
        return;
      }

      const reveal = root.hasAttribute("data-intro");
      revealIntroCopy();
      const count = { value: 0 };
      readout.textContent = "0";
      context.add(() => {
        openingTimeline = gsap.timeline({ onComplete: finishIntro });
        openingTimeline.to(opening, { value: 1, duration: .9, ease: "power3.out" }, 0);
        if (reveal) {
          openingTimeline.fromTo(root.querySelectorAll(".hero-intro-item"), { opacity: 0, y: 10 }, {
            opacity: 1, y: 0, duration: .46, stagger: .065, ease: "power3.out",
          }, .11);
        }
        openingTimeline.to(count, {
          value: total, duration: .66, ease: "power3.out",
          onUpdate: () => { readout.textContent = formatCount.format(Math.round(count.value)); },
        }, .21);
      });
      invalidate();
    },
    finishIntro,
    dispose() {
      disposed = true;
      events.abort();
      if (request !== undefined) cancelAnimationFrame(request);
      finishIntro();
      listeners.clear();
    },
  };
}
