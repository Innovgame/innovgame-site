import { ArrowRight } from "lucide-react";
import type { MouseEvent } from "react";
import { projectAnchor, projectHref } from "../data/site";
import type { PipelineStage, Project, ProjectId } from "../data/site";
import { DemoButton, ExternalButton } from "./Actions";

type ProjectCardProps = {
  project: Project;
  onOpen(event: MouseEvent<HTMLAnchorElement>, project: Project): void;
  onHover(project: ProjectId | null): void;
  onFocus(project: ProjectId | null): void;
};

function Pipeline({ stages }: { stages: readonly PipelineStage[] }) {
  return (
    <ol className="pipeline font-mono" aria-label="处理管线" role="list">
      {stages.map((stage) => (
        <li key={stage.label}>
          <span aria-hidden="true" className="pipeline-segment" data-tone={stage.tone} />
          {stage.shortLabel ? (
            <>
              <span className="sr-only">{stage.label}</span>
              <span aria-hidden="true">{stage.shortLabel}</span>
            </>
          ) : <span>{stage.label}</span>}
        </li>
      ))}
    </ol>
  );
}

export function ProjectTags({ tags }: { tags: readonly string[] }) {
  return (
    <ul className="project-tags font-mono" role="list" aria-label="技术标签" lang="en">
      {tags.map((tag) => <li key={tag}>{tag}</li>)}
    </ul>
  );
}

export function ProjectCard({ project, onOpen, onHover, onFocus }: ProjectCardProps) {
  const titleId = project.name + "-title";
  const Title = project.id === "f3mf" ? "h3" : "h2";

  return (
    <article
      id={projectAnchor(project)}
      className="project-card frost"
      aria-labelledby={titleId}
      onPointerEnter={(event) => { if (event.pointerType !== "touch") onHover(project.id); }}
      onPointerLeave={(event) => { if (event.pointerType !== "touch") onHover(null); }}
      onFocus={() => onFocus(project.id)}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) onFocus(null); }}
    >
      <div className="card-meta">
        <span className="dial-type code-badge">{project.subtitle}</span>
        <span className="dial-type license-badge" lang="en">{project.license}</span>
      </div>
      <Title id={titleId} className="project-card-title" lang="en">{project.name}</Title>
      <p className="repo-path font-mono" lang="en">{project.repository}</p>
      <p className="tile-copy project-description">{project.description}</p>
      <ProjectTags tags={project.tags} />
      <Pipeline stages={project.stages} />
      <div className="project-actions action-row">
        <DemoButton href={project.demoUrl} />
        <ExternalButton href={project.githubUrl}>GitHub</ExternalButton>
        <a className="text-action" href={projectHref(project)} aria-label={project.name + " 架构详情"} onClick={(event) => onOpen(event, project)}>
          架构详情 <ArrowRight size={14} strokeWidth={1.65} aria-hidden="true" />
        </a>
      </div>
    </article>
  );
}
