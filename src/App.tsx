import { gsap } from "gsap";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { MouseEvent } from "react";
import { Hero3DStage } from "./components/hero3d/Hero3DStage";
import { chapters, projectChapter } from "./components/hero3d/story";
import { attachStory } from "./components/hero3d/storyScroll";
import type { StoryController } from "./components/hero3d/storyScroll";
import { Overview } from "./components/Overview";
import { ProjectView } from "./components/ProjectView";
import { TopNav } from "./components/TopNav";
import { projectAnchor, projectHref, projects, site } from "./data/site";
import type { Project, ProjectId } from "./data/site";

function readHash() {
  return window.location.hash;
}

function subscribeToHash(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  window.addEventListener("hashchange", onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener("hashchange", onChange);
  };
}

export function App() {
  const hash = useSyncExternalStore(subscribeToHash, readHash);
  const project = projects.find((entry) => projectHref(entry) === hash);
  const main = useRef<HTMLElement>(null);
  const triangles = useRef<HTMLElement>(null);
  const story = useRef<StoryController | null>(null);
  const previousProject = useRef<Project | undefined>(undefined);
  const opener = useRef<HTMLAnchorElement | null>(null);
  const [hoveredProject, setHoveredProject] = useState<ProjectId | null>(null);
  const [focusedProject, setFocusedProject] = useState<ProjectId | null>(null);

  useLayoutEffect(() => {
    document.title = site.title;
    const initialHash = readHash();
    const initialProject = projects.find((entry) =>
      projectHref(entry) === initialHash || "#" + projectAnchor(entry) === initialHash);
    const anchor = initialProject ? projectChapter(initialProject.id) : initialHash.slice(1);
    const controller = attachStory(main.current!, chapters.findIndex(({ id }) => id === anchor), triangles.current!);
    story.current = controller;
    return () => {
      controller.dispose();
      story.current = null;
    };
  }, []);

  useEffect(() => {
    const controller = story.current;
    if (!controller) return;
    const scope = gsap.context(() => {}, controller.root);
    scope.add(() => controller.connectScroll(scope));
    const media = gsap.matchMedia(controller.root);
    media.add({ motion: "(prefers-reduced-motion: no-preference)", reduced: "(prefers-reduced-motion: reduce)" }, ({ conditions }) => {
      controller.setReduced(Boolean(conditions?.reduced));
    });
    return () => {
      media.revert();
      scope.revert();
    };
  }, []);

  useLayoutEffect(() => {
    let focusFrame: number | undefined;
    if (previousProject.current && !project) {
      const card = document.getElementById(projectAnchor(previousProject.current));
      const link = opener.current ?? card?.querySelector<HTMLAnchorElement>('a[href^="#/p/"]');
      // History traversal finishes its own focus restoration after popstate.
      if (link) focusFrame = requestAnimationFrame(() => link.focus({ preventScroll: true }));
      opener.current = null;
    }
    previousProject.current = project;
    return () => { if (focusFrame !== undefined) cancelAnimationFrame(focusFrame); };
  }, [project]);

  function openProject(event: MouseEvent<HTMLAnchorElement>, next: Project) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    const href = projectHref(next);
    if (project) history.replaceState(history.state, "", href);
    else {
      opener.current = event.currentTarget;
      history.pushState({ fromStory: true }, "", href);
    }
    window.dispatchEvent(new PopStateEvent("popstate"));
  }

  function closeProject() {
    if (!project) return;
    if (history.state?.fromStory) {
      history.back();
    } else {
      const anchor = projectChapter(project.id);
      history.replaceState(null, "", "#" + anchor);
      story.current?.goTo(chapters.findIndex(({ id }) => id === anchor));
      window.dispatchEvent(new PopStateEvent("popstate"));
    }
  }

  return (
    <>
      <a href="#main-content" className="skip-link" onClick={(event) => {
        event.preventDefault();
        main.current?.focus({ preventScroll: true });
        main.current?.scrollIntoView({ block: "start" });
      }}>跳到{site.name}主要内容</a>
      <TopNav />
      <Hero3DStage story={story} project={project?.id ?? null} preview={hoveredProject ?? focusedProject} />
      <main ref={main} id="main-content" className="story" tabIndex={-1}>
        <div className="story-track" aria-hidden="true">
          {chapters.map(({ id, center }) => <span id={id} key={id} style={{ top: id === "top" ? 0 : center * 100 + "%" }} />)}
        </div>
        <div className="story-pinned">
          <Overview triangles={triangles} onOpen={openProject} onHover={setHoveredProject} onFocus={setFocusedProject} />
        </div>
      </main>
      <ProjectView project={project} onClose={closeProject} onOpen={openProject} />
    </>
  );
}
