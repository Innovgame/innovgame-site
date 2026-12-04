import { ArrowRight, X } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import type { MouseEvent } from "react";
import { projectHref, projectIndex, projects, projectSide } from "../data/site";
import type { Project } from "../data/site";
import { DemoButton, ExternalButton } from "./Actions";
import { ProjectTags } from "./ProjectCard";
import { ProjectDiagram } from "./diagrams/ProjectDiagram";

type ProjectViewProps = {
  project: Project | undefined;
  onClose(): void;
  onOpen(event: MouseEvent<HTMLAnchorElement>, project: Project): void;
};

export function ProjectView({ project, onClose, onOpen }: ProjectViewProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (!project) {
      if (node.open) node.close();
      return;
    }

    if (!node.open) node.showModal();
    node.scrollTop = 0;
    close.current?.focus({ preventScroll: true });
  }, [project]);

  const index = project ? projectIndex(project.id) : -1;
  const nextProject = index >= 0 && projects.length > 1 ? projects[(index + 1) % projects.length] : undefined;

  return (
    <dialog
      ref={dialog}
      className="project-drawer"
      data-lenis-prevent
      data-side={project ? projectSide(index) : undefined}
      data-project={project?.id}
      aria-labelledby="project-title"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right ||
            event.clientY < rect.top || event.clientY > rect.bottom) onClose();
      }}
    >
      {project && (
        <>
          <header className="drawer-header">
            <span className="dial-type code-badge" lang="en">{project.code} / {project.license}</span>
            <button ref={close} type="button" className="pill pill-outline drawer-close" aria-label="关闭" onClick={onClose}>
              <X size={18} strokeWidth={1.5} absoluteStrokeWidth />
            </button>
          </header>
          <h2 id="project-title" className="project-title" lang="en">{project.name}</h2>
          <p className="repo-path font-mono" lang="en">{project.repository}</p>
          <p className="tile-copy project-description">{project.description}</p>
          <div className="action-row drawer-actions">
            {project.demoUrl && <DemoButton href={project.demoUrl} />}
            <ExternalButton href={project.githubUrl}>GitHub</ExternalButton>
            {project.issuesUrl && <ExternalButton href={project.issuesUrl}>Issues</ExternalButton>}
          </div>

          <section className="drawer-section" aria-labelledby="specs-title">
            <h3 id="specs-title" className="tile-title">技术规格</h3>
            <dl className="specs-list">
              <div><dt>协议</dt><dd lang="en">{project.license}</dd></div>
              {project.language && <div><dt>语言</dt><dd lang="en">{project.language}</dd></div>}
            </dl>
            <ProjectTags tags={project.tags} />
          </section>

          <section className="drawer-section" aria-labelledby="diagram-title">
            <h3 id="diagram-title" className="tile-title">数据流</h3>
            <ProjectDiagram project={project} />
          </section>
          <section className="drawer-section" aria-labelledby="mechanisms-title">
            <h3 id="mechanisms-title" className="tile-title">实现要点</h3>
            <ol className="mechanism-list" role="list">
              {project.mechanisms.map((mechanism) => (
                <li key={mechanism.index}>
                  <span className="dial-type">{mechanism.index}</span>
                  <div>
                    <h4>{mechanism.title}</h4>
                    <p>{mechanism.description}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          <footer className="drawer-section drawer-footer">
            {nextProject && (
              <a href={projectHref(nextProject)} className="text-action" onClick={(event) => onOpen(event, nextProject)}>
                <span className="drawer-next-label">继续看 </span><span lang="en">{nextProject.name}</span>
                <ArrowRight size={14} strokeWidth={1.5} absoluteStrokeWidth aria-hidden="true" />
              </a>
            )}
            <ExternalButton href={project.githubUrl}>源码仓库</ExternalButton>
          </footer>
        </>
      )}
    </dialog>
  );
}
