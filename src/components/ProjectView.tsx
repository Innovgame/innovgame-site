import { ArrowRight, X } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import type { MouseEvent } from "react";
import { projectById, projectHref, site } from "../data/site";
import type { Project } from "../data/site";
import { DemoButton, ExternalButton } from "./Actions";
import { GithubCopy } from "./GithubCopy";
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

  const nextProject = project && projectById[project.id === "f3mf" ? "mqlt" : "f3mf"];

  return (
    <dialog
      ref={dialog}
      className="project-drawer"
      data-side={project?.id === "mqlt" ? "right" : "left"}
      aria-labelledby="project-title"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right ||
            event.clientY < rect.top || event.clientY > rect.bottom) onClose();
      }}
    >
      {project && nextProject && (
        <>
          <header className="drawer-header">
            <span className="dial-type code-badge" lang="en">{project.code} / {project.license}</span>
            <button ref={close} type="button" className="pill pill-outline drawer-close" aria-label="关闭架构详情" onClick={onClose}>
              <X size={20} strokeWidth={1.6} />
            </button>
          </header>
          <h2 id="project-title" className="project-title" lang="en">{project.name}</h2>
          <p className="repo-path font-mono" lang="en">{project.repository}</p>
          <p className="tile-copy project-description">{project.description}</p>
          <div className="action-row drawer-actions">
            <DemoButton href={project.demoUrl} />
            <ExternalButton href={project.githubUrl}>GitHub</ExternalButton>
            <ExternalButton href={project.issuesUrl}>Issues</ExternalButton>
          </div>

          <section className="drawer-section" aria-labelledby="specs-title">
            <h3 id="specs-title" className="tile-title">项目规格</h3>
            <dl className="specs-list">
              <div><dt>协议</dt><dd lang="en">{project.license}</dd></div>
              <div><dt>语言</dt><dd lang="en">TypeScript</dd></div>
            </dl>
            <ProjectTags tags={project.tags} />
          </section>

          <section className="drawer-section" aria-labelledby="diagram-title">
            <h3 id="diagram-title" className="tile-title">架构图</h3>
            <ProjectDiagram project={project.id} />
          </section>
          <section className="drawer-section" aria-labelledby="mechanisms-title">
            <h3 id="mechanisms-title" className="tile-title">关键机制</h3>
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
            <a href={projectHref(nextProject)} className="text-action" onClick={(event) => onOpen(event, nextProject)}>
              <span lang="en">{nextProject.name}</span> <ArrowRight size={16} aria-hidden="true" />
            </a>
            <div className="action-row">
              <GithubCopy />
              <ExternalButton href={site.githubUrl}>打开 GitHub</ExternalButton>
            </div>
          </footer>
        </>
      )}
    </dialog>
  );
}
