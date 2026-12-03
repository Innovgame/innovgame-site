import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { chapterIndex, chapters, panelReveal, unit } from "./story";
import type { StoryFrame } from "./story";

gsap.registerPlugin(ScrollTrigger);

const settle = 0.0001;
const openingDuration = 900;
const readyDeadline = 1200;

// Invert the time axis of cubic-bezier(.16,.84,.24,1).
function openingEase(time: number) {
  let lo = 0;
  let hi = 1;
  for (let iteration = 0; iteration < 12; iteration++) {
    const t = (lo + hi) * 0.5;
    const u = 1 - t;
    const x = 3 * u * u * t * .16 + 3 * u * t * t * .24 + t ** 3;
    if (x < time) lo = t;
    else hi = t;
  }
  const t = (lo + hi) * 0.5;
  const u = 1 - t;
  return 3 * u * u * t * .84 + 3 * u * t * t + t ** 3;
}

export type StoryController = ReturnType<typeof attachStory>;

export function attachStory(root: HTMLElement, initialChapter: number) {
  const panels = Array.from(root.querySelectorAll<HTMLElement>("[data-story-act]"));
  const setters = panels.map((panel) => ({
    opacity: gsap.quickSetter(panel, "opacity"),
    transform: gsap.quickSetter(panel, "transform"),
    children: [1, 2, 3].map((level) => gsap.quickSetter(panel, "--enter-" + level)),
  }));
  const pinned = root.querySelector<HTMLElement>(".story-pinned")!;
  const hint = root.querySelector<HTMLElement>(".scroll-hint")!;
  let reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const events = new AbortController();
  const { signal } = events;
  const listeners = new Set<(frame: StoryFrame) => void>();
  let range = 1;

  function measure() {
    range = Math.max(1, root.offsetHeight - document.documentElement.clientHeight);
  }

  measure();
  if (initialChapter >= 0) window.scrollTo({ top: chapters[initialChapter].center * range, behavior: "instant" });
  let target = unit(window.scrollY / range);
  let progress = target;
  let renderedProgress = NaN;
  let renderedJump: typeof jump;
  let renderedReduced: boolean | undefined;
  let frame: number | undefined;
  let lastTime = 0;
  let jump: { from: number; to: number; destination: number } | undefined;
  let openingAt: number | undefined;
  let openingTimeline: gsap.core.Timeline | undefined;
  const openingPose = { value: 1 };
  let introTimer: number | undefined;
  let hintTimer: number | undefined;
  let hasLeftTop = target > .008;

  function invalidate() {
    if (frame === undefined && !document.hidden) frame = requestAnimationFrame(tick);
  }

  function finishIntro() {
    openingAt = undefined;
    openingPose.value = 1;
    openingTimeline?.revert();
    openingTimeline = undefined;
    clearTimeout(introTimer);
    delete pinned.dataset.intro;
  }

  if (!reduced && window.scrollY < 10 && performance.now() < readyDeadline) {
    pinned.dataset.intro = "pending";
    introTimer = window.setTimeout(finishIntro, readyDeadline - performance.now());
  }

  function paintPanels(chapter: number) {
    if (renderedProgress === progress && renderedJump === jump && renderedReduced === reduced) return;
    panels.forEach((panel, index) => {
      const segment = chapters[index];
      const enter = panelReveal(progress, segment);
      const exit = progress > segment.leave ? unit((progress - segment.leave) / (segment.end - segment.leave)) ** 3 : 0;
      const omitted = jump && index !== jump.from && index !== jump.to;
      const opacity = omitted ? 0 : reduced ? Number(index === chapter) : enter * (1 - exit);
      const { opacity: setOpacity, transform, children } = setters[index];
      setOpacity(opacity.toFixed(4));
      // A full transform string keeps the scroll-derived pose outside GSAP's tween cache.
      panel.style.transform = reduced ? "none" : "translate3d(0," + (28 * (1 - enter) - 20 * exit).toFixed(2) + "px,0)";
      void transform;
      children.forEach((set, level) => set(reduced ? 1 : panelReveal(progress, segment, (level + 1) * .012).toFixed(4)));
      const interactive = opacity > .5;
      if (panel.hasAttribute("data-interactive") !== interactive) panel.toggleAttribute("data-interactive", interactive);
    });
    renderedProgress = progress;
    renderedJump = jump;
    renderedReduced = reduced;
  }

  function paintHint() {
    if (progress > .008) hasLeftTop = true;
    if (reduced || progress > .008 || (hasLeftTop && window.scrollY >= 10)) {
      hint.removeAttribute("data-visible");
      clearTimeout(hintTimer);
      hintTimer = undefined;
    } else if (!hasLeftTop) {
      hint.setAttribute("data-visible", "");
    } else if (!hint.hasAttribute("data-visible") && hintTimer === undefined) {
      hintTimer = window.setTimeout(() => {
        hintTimer = undefined;
        if (!reduced && progress <= .008 && window.scrollY < 10) hint.setAttribute("data-visible", "");
      }, 4000);
    }
  }

  function tick(now: number) {
    frame = undefined;
    const dt = lastTime ? Math.min((now - lastTime) / 1000, .1) : 1 / 60;
    lastTime = now;
    const previous = progress;
    progress = reduced || Math.abs(target - progress) < settle
      ? target
      : target + (progress - target) * Math.exp(-7 * dt);
    if (jump && Math.abs(progress - jump.destination) < .002 && Math.abs(target - jump.destination) < .002) jump = undefined;

    if (openingAt !== undefined) {
      const elapsed = now - openingAt;
      if (reduced || elapsed >= openingDuration) finishIntro();
      else openingTimeline?.time(Math.max(0, elapsed) / 1000);
    }
    const chapter = chapterIndex(progress);
    paintPanels(chapter);
    paintHint();
    const state = { now, dt, progress, delta: progress - previous, chapter, reduced, jumping: !!jump, opening: openingPose.value };
    for (const listener of listeners) listener(state);
    if (progress !== target || openingAt !== undefined) invalidate();
  }

  function syncScroll(position = unit(window.scrollY / range)) {
    target = position;
    if (window.scrollY >= 10 && pinned.dataset.intro === "pending") finishIntro();
    invalidate();
  }

  function goTo(index: number) {
    const destination = chapters[index].center;
    jump = !reduced && Math.abs(destination - progress) > .3
      ? { from: chapterIndex(progress), to: index, destination }
      : undefined;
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
    if (pinned.dataset.intro === "pending") finishIntro();
    const index = panels.indexOf(panel);
    if (!panel.hasAttribute("data-interactive") && jump?.to !== index) goTo(index);
  }, { signal });

  window.addEventListener("scrollend", endJump, { signal });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
      lastTime = 0;
    } else {
      syncScroll();
    }
  }, { signal });

  paintPanels(chapterIndex(progress));
  invalidate();

  return {
    goTo,
    invalidate,
    connectScroll() {
      // The CSS sticky layer owns pinning. ScrollTrigger samples native scroll, then both
      // the panels and the scene consume the same time-based damping in tick().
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
        jump = undefined;
      }
      invalidate();
    },
    subscribe(listener: (frame: StoryFrame) => void) {
      listeners.add(listener);
      invalidate();
      return () => { listeners.delete(listener); };
    },
    beginIntro(now: number) {
      if (pinned.dataset.intro === "pending" && !reduced && window.scrollY < 10 && now <= readyDeadline) {
        clearTimeout(introTimer);
        openingAt = now;
        pinned.dataset.intro = "playing";
        openingPose.value = 0;
        openingTimeline = gsap.timeline({ paused: true });
        openingTimeline
          .to(openingPose, { value: 1, duration: .9, ease: openingEase }, 0)
          .fromTo(pinned.querySelectorAll(".hero-copy > *"), { opacity: 0, y: 14 }, {
            opacity: 1, y: 0, duration: .4, stagger: .08, ease: "power3.out", immediateRender: true,
          }, .18);
        invalidate();
      } else {
        finishIntro();
      }
    },
    finishIntro,
    dispose() {
      events.abort();
      if (frame !== undefined) cancelAnimationFrame(frame);
      clearTimeout(hintTimer);
      finishIntro();
      listeners.clear();
    },
  };
}
