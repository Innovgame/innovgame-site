import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { MouseEvent } from "react";
import { Hero3DStage } from "./components/hero3d/Hero3DStage";
import { chapterForHash, chapters, closingChapterIndex, projectChapterIndex } from "./components/hero3d/story";
import { attachStory } from "./components/hero3d/storyScroll";
import type { StoryController } from "./components/hero3d/storyScroll";
import { Overview } from "./components/Overview";
import { ProjectView } from "./components/ProjectView";
import { TopNav } from "./components/TopNav";
import { projectAnchor, projectHref, projects, site } from "./data/site";
import type { Project } from "./data/site";
import type { StageStats } from "./components/hero3d/story";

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
  const opener = useRef<{ link: HTMLAnchorElement; scroll: number } | null>(null);
  const [stats, setStats] = useState<StageStats | null>(null);
  const [chapter, setChapter] = useState(0);
  const activeLocation = chapter === 0 ? "#top" : chapter === closingChapterIndex ? "#about" : "#projects";

  useLayoutEffect(() => {
    document.title = site.title;
    const controller = attachStory(main.current!, chapterForHash(readHash(), true), triangles.current!);
    story.current = controller;
    return () => {
      controller.dispose();
      story.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    let focusFrame: number | undefined;
    if (previousProject.current && !project) {
      const card = document.getElementById(projectAnchor(previousProject.current));
      const openedAt = opener.current;
      const link = openedAt?.link ?? card?.querySelector<HTMLAnchorElement>('a[href^="#/p/"]');
      if (openedAt) story.current?.restoreReadingPosition(openedAt.scroll);
      const focused = document.activeElement;
      focusFrame = requestAnimationFrame(() => {
        if (document.activeElement === focused || document.activeElement === document.body) {
          link?.focus({ preventScroll: true });
        }
      });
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
      opener.current = { link: event.currentTarget, scroll: window.scrollY };
      history.pushState({ fromStory: true }, "", href);
    }
    window.dispatchEvent(new PopStateEvent("popstate"));
  }

  function closeProject() {
    if (!project) return;
    if (history.state?.fromStory) {
      history.back();
    } else {
      const index = projectChapterIndex(project.id);
      history.replaceState(null, "", "#" + chapters[index].id);
      story.current?.goTo(index, true);
      window.dispatchEvent(new PopStateEvent("popstate"));
    }
  }

  return (
    <>
      <a href="#main-content" className="skip-link" onClick={(event) => {
        event.preventDefault();
        main.current?.focus({ preventScroll: true });
        story.current?.goTo(0);
      }}>跳到{site.name}主要内容</a>
      <TopNav activeLocation={activeLocation} />
      <Hero3DStage story={story} project={project?.id ?? null} onStats={setStats} onChapterChange={setChapter} />
      <main ref={main} id="main-content" className="story" tabIndex={-1}>
        <Overview triangles={triangles} stats={stats} onOpen={openProject} />
      </main>
      <ProjectView project={project} onClose={closeProject} onOpen={openProject} />
    </>
  );
}
