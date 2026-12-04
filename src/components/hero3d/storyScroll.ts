import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import { chapterForHash, chapters, unit } from "./story";
import type { StoryFrame } from "./story";
import { blendPositions, createStageLayout } from "./stageLayout";
import type { StagePosition } from "./stageLayout";

gsap.registerPlugin(ScrollTrigger);
gsap.ticker.lagSmoothing(0);

const formatCount = new Intl.NumberFormat("en-US");
const easeInOutQuart = (t: number) => t < .5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2;

export type StoryController = ReturnType<typeof attachStory>;

export function attachStory(root: HTMLElement, initialChapter: number, readout: HTMLElement) {
  const events = new AbortController();
  const { signal } = events;
  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  const listeners = new Set<(frame: StoryFrame) => void>();
  const hint = root.querySelector<HTMLElement>(".scroll-hint")!;
  const layout = createStageLayout(root);
  let reduced = media.matches;
  let lenis: Lenis | undefined;
  let disposed = false;
  let dirty = true;
  let measuring = false;
  let resizeTimer: number | undefined;
  let scroll = window.scrollY;
  let position = layout.sample(scroll, reduced);
  let jump: { start: number; destination: number; from: StagePosition; to: StagePosition } | undefined;
  let recovery: { from: StagePosition; elapsed: number } | undefined;
  const initialHash = window.location.hash;
  let lastHash = initialHash;
  const previousScrollRestoration = history.scrollRestoration;
  history.scrollRestoration = "manual";
  let dialogOpen = false;
  let introEligible = !reduced && initialChapter <= 0 && scroll < 10;
  const opening = { value: introEligible ? 0 : 1 };
  let introTimeline: gsap.core.Timeline | undefined;
  let introTimer: number | undefined;
  let revealContext: gsap.Context | undefined;
  let triangles: number | undefined;

  function invalidate() { dirty = true; }

  function refresh() {
    if (disposed || measuring) return;
    measuring = true;
    layout.measure();
    lenis?.resize();
    jump = undefined;
    recovery = undefined;
    ScrollTrigger.refresh();
    measuring = false;
    invalidate();
  }

  function onRefresh() {
    if (!measuring) {
      layout.measure();
      lenis?.resize();
      invalidate();
    }
  }

  function scheduleRefresh() {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      resizeTimer = undefined;
      refresh();
    }, 150);
  }

  if (introEligible) {
    root.setAttribute("data-intro-pending", "");
    introTimer = window.setTimeout(finishIntro, 1000);
  }

  function finishIntro() {
    introEligible = false;
    window.clearTimeout(introTimer);
    root.removeAttribute("data-intro-pending");
    introTimeline?.kill();
    introTimeline = undefined;
    gsap.set(root.querySelectorAll(".hero-intro-item"), { clearProps: "opacity,transform" });
    opening.value = 1;
    if (triangles !== undefined) readout.textContent = formatCount.format(triangles);
    invalidate();
  }

  function setupMotion() {
    revealContext?.revert();
    revealContext = undefined;
    lenis?.destroy();
    lenis = undefined;
    if (reduced) {
      finishIntro();
      return;
    }
    lenis = new Lenis({
      lerp: .085,
      smoothWheel: true,
      wheelMultiplier: .9,
      syncTouch: false,
      touchMultiplier: 1,
      autoRaf: false,
      autoResize: true,
      anchors: false,
      prevent: (node) => Boolean(node.closest("dialog, [data-lenis-prevent]")),
    });
    if (dialogOpen) lenis.stop();
    revealContext = gsap.context(() => {
      for (const element of root.querySelectorAll<HTMLElement>("[data-reveal]")) {
        gsap.fromTo(element, { clipPath: "inset(0 0 100% 0)" }, {
          clipPath: "inset(0)", duration: .7, ease: "expo.out",
          scrollTrigger: { trigger: element, start: "top 80%", once: true },
        });
      }
      for (const element of root.querySelectorAll<HTMLElement>("[data-pipeline]")) {
        gsap.fromTo(element.querySelectorAll(".pipeline-segment"), { scaleX: 0 }, {
          scaleX: 1, duration: .7, ease: "expo.out",
          scrollTrigger: { trigger: element, start: "top 75%", once: true },
        });
      }
    }, root);
  }

  function tick(time: number, deltaTime: number) {
    if (disposed || document.hidden) return;
    lenis?.raf(time * 1000);
    ScrollTrigger.update();
    const nextScroll = lenis?.scroll ?? window.scrollY;
    const dt = Math.min(Math.max(deltaTime / 1000, .001), .1);
    const delta = (nextScroll - scroll) / layout.range;
    if (reduced && !dirty && nextScroll === scroll) return;
    dirty = false;
    scroll = nextScroll;
    if (scroll >= 10 && introEligible) finishIntro();
    let next = layout.sample(scroll, reduced, resizeTimer !== undefined ? position.chapter : undefined);

    if (jump) {
      const t = unit((scroll - jump.start) / (jump.destination - jump.start));
      next = blendPositions(jump.from, jump.to, t, layout.mobile ? .1 : 0, true);
      if (t >= 1) jump = undefined;
    } else if (recovery) {
      recovery.elapsed += dt;
      const mix = unit(recovery.elapsed / .24);
      next = blendPositions(recovery.from, next, mix, 0, true);
      if (mix >= 1) recovery = undefined;
    }

    position = next;
    layout.fadeCopy(scroll, reduced);
    hint.toggleAttribute("data-visible", scroll <= 8);
    const frame: StoryFrame = {
      ...position, now: performance.now(), dt, progress: unit(scroll / layout.range), delta, scroll, vh: layout.vh,
      reduced, mobile: layout.mobile, opening: opening.value, drawerBox: layout.drawerBox,
    };
    for (const listener of listeners) listener(frame);
  }

  function goTo(index: number, immediate = false) {
    if (index < 0 || index >= chapters.length) return;
    const destination = layout.target(index);
    const from = position;
    const span = Math.abs(index - from.chapter);
    const start = lenis?.scroll ?? window.scrollY;
    finishIntro();
    recovery = undefined;
    jump = !reduced && !immediate && span >= 2 && Math.abs(destination - start) > 1
      ? { start, destination, from, to: layout.sample(destination, false) }
      : undefined;
    if (lenis) {
      const activeJump = jump;
      lenis.scrollTo(destination, {
        immediate, force: immediate, lock: false,
        duration: Math.min(1.8, Math.max(.9, .9 + .25 * span)),
        easing: easeInOutQuart,
        onComplete: () => {
          if (jump === activeJump) jump = undefined;
          invalidate();
        },
      });
    } else {
      window.scrollTo({ top: destination, behavior: "instant" });
    }
    invalidate();
  }

  function interruptJump() {
    if (!jump) return;
    jump = undefined;
    recovery = { from: position, elapsed: 0 };
    invalidate();
  }

  function syncDialog() {
    const open = Boolean(document.querySelector("dialog[open]"));
    if (dialogOpen !== open) {
      dialogOpen = open;
      if (open) {
        interruptJump();
        lenis?.stop();
      } else lenis?.start();
    }
    refresh();
  }

  document.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = (event.target as Element | null)?.closest<HTMLAnchorElement>('a[href^="#"]');
    const href = anchor?.getAttribute("href") ?? "";
    const index = chapterForHash(href);
    if (index < 0) return;
    event.preventDefault();
    if (window.location.hash !== href) history.pushState(null, "", href);
    lastHash = href;
    goTo(index);
  }, { signal });

  function hashChanged(event: Event) {
    const next = window.location.hash;
    if (lastHash === next) return;
    const previous = lastHash;
    lastHash = next;
    if (next.startsWith("#/p/")) {
      // The application opens details in place. A browser fragment navigation
      // to a details URL also positions the underlying story.
      if (event.isTrusted && !history.state?.fromStory) goTo(chapterForHash(next, true), true);
      return;
    }
    if (previous.startsWith("#/p/")) return; // Closing a drawer restores the reading position.
    const index = chapterForHash(next || "#top");
    if (index >= 0) goTo(index);
  }
  window.addEventListener("popstate", hashChanged, { signal });
  window.addEventListener("hashchange", hashChanged, { signal });
  window.addEventListener("wheel", interruptJump, { signal, passive: true });
  function interruptNativeJump() {
    if (!jump) return;
    lenis?.reset();
    interruptJump();
  }
  window.addEventListener("touchstart", interruptNativeJump, { signal, passive: true });
  window.addEventListener("pointerdown", (event) => {
    if (event.clientX >= document.documentElement.clientWidth) interruptNativeJump();
  }, { signal, passive: true });
  window.addEventListener("keydown", (event) => {
    if (!event.defaultPrevented && ["PageUp", "PageDown", "Home", "End", "ArrowUp", "ArrowDown", " "].includes(event.key)) {
      interruptNativeJump();
    }
  }, { signal });
  window.addEventListener("scrollend", () => {
    if (jump && !lenis?.isScrolling) interruptJump();
  }, { signal });

  media.addEventListener("change", () => {
    reduced = media.matches;
    jump = recovery = undefined;
    setupMotion();
    refresh();
  }, { signal });
  window.addEventListener("resize", scheduleRefresh, { signal });
  document.addEventListener("visibilitychange", invalidate, { signal });
  ScrollTrigger.addEventListener("refresh", onRefresh);
  const observer = new ResizeObserver(scheduleRefresh);
  observer.observe(document.body);
  const dialogObserver = new MutationObserver(syncDialog);
  dialogObserver.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["open", "data-project"] });

  setupMotion();
  syncDialog();
  gsap.ticker.add(tick);
  void document.fonts.ready.then(() => {
    if (disposed) return;
    refresh();
    if (window.location.hash === initialHash && initialChapter >= 0 && (initialChapter !== 0 || window.scrollY > 0)) {
      goTo(initialChapter, true);
    }
  });

  return {
    root,
    goTo,
    invalidate,
    restoreReadingPosition(y: number) {
      jump = recovery = undefined;
      if (lenis) {
        lenis.reset();
        lenis.scrollTo(y, { immediate: true, force: true });
      } else window.scrollTo({ top: y, behavior: "instant" });
      invalidate();
    },
    subscribe(listener: (frame: StoryFrame) => void) {
      listeners.add(listener);
      invalidate();
      return () => { listeners.delete(listener); };
    },
    beginIntro(total: number) {
      triangles = total;
      if (!introEligible || reduced || scroll >= 10) {
        finishIntro();
        return;
      }
      window.clearTimeout(introTimer);
      root.removeAttribute("data-intro-pending");
      const count = { value: 0 };
      readout.textContent = "0";
      introTimeline = gsap.timeline({ onComplete: finishIntro });
      introTimeline.to(opening, { value: 1, duration: .9, ease: "power3.out" }, 0);
      introTimeline.fromTo(root.querySelectorAll(".hero-intro-item"), { opacity: 0, y: 10 }, {
        opacity: 1, y: 0, duration: .46, stagger: .065, ease: "power3.out",
        clearProps: "opacity,transform",
      }, .11);
      introTimeline.to(count, {
        value: total, duration: .66, ease: "power3.out",
        onUpdate: () => { readout.textContent = formatCount.format(Math.round(count.value)); },
      }, .21);
    },
    finishIntro,
    dispose() {
      disposed = true;
      history.scrollRestoration = previousScrollRestoration;
      events.abort();
      observer.disconnect();
      dialogObserver.disconnect();
      window.clearTimeout(resizeTimer);
      gsap.ticker.remove(tick);
      ScrollTrigger.removeEventListener("refresh", onRefresh);
      revealContext?.revert();
      lenis?.destroy();
      finishIntro();
      layout.dispose();
      listeners.clear();
    },
  };
}
