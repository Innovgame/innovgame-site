import { ArrowRight } from "lucide-react";
import type { CSSProperties, MouseEvent } from "react";
import { projectAnchor, projectCount, projectHref } from "../data/site";
import type { PipelineStage, Project } from "../data/site";
import { DemoButton, ExternalButton, Fraction, Sep } from "./Actions";

type ProjectCardProps = {
  project: Project;
  index: number;
  onOpen(event: MouseEvent<HTMLAnchorElement>, project: Project): void;
};

function Pipeline({ stages }: { stages: readonly PipelineStage[] }) {
  return (
    <ol className="pipeline" aria-label="处理管线" data-pipeline data-fade-unit>
      {stages.map((stage, index) => (
        <li key={stage.label} data-tone={stage.tone}>
          <span aria-hidden="true" className="pipeline-index hud" lang="en">{String(index + 1).padStart(2, "0")}</span>
          <span aria-hidden="true" className="pipeline-segment" />
          {stage.shortLabel ? (
            <>
              <span className="sr-only">{stage.label}</span>
              <span className="pipeline-label" aria-hidden="true">{stage.shortLabel}</span>
            </>
          ) : <span className="pipeline-label">{stage.label}</span>}
        </li>
      ))}
    </ol>
  );
}

export function ProjectTags({ tags }: { tags: readonly string[] }) {
  return (
    <p className="project-tags font-mono" aria-label="技术标签" lang="en">
      {tags.map((tag, index) => <span key={tag}>{index > 0 && <Sep />}{tag}</span>)}
    </p>
  );
}

export function ProjectCard({ project, index, onOpen }: ProjectCardProps) {
  const titleId = project.name + "-title";

  const titleChars = project.titleLines
    ? Math.max(...project.titleLines.map((line) => line.length))
    : project.name.length;

  return (
    <article id={projectAnchor(project)} className="project-card" aria-labelledby={titleId}>
      <div className="card-meta" data-fade-unit>
        <span className="hud" lang="en">{project.code}<Sep />{project.license}</span>
        <span className="project-kind">{project.subtitle}</span>
      </div>
      <Fraction index={String(index + 1).padStart(2, "0")} total={projectCount} />
      <h3
        id={titleId}
        className="project-card-title"
        lang="en"
        aria-label={project.name}
        style={{ "--title-chars": titleChars } as CSSProperties}
        data-reveal
        data-fade-unit
      >
        {project.titleLines?.map((line, index) => <span key={index}>{line}</span>) ?? project.name}
      </h3>
      <p className="repo-path font-mono" lang="en" data-fade-unit>{project.repository}</p>
      <p className="lead project-description" data-fade-unit>{project.description}</p>
      <dl className="project-specs">
        <div data-fade-unit><dt className="hud" lang="en">LICENSE</dt><dd lang="en">{project.license}</dd></div>
        {project.language && <div data-fade-unit><dt className="hud" lang="en">LANG</dt><dd lang="en">{project.language}</dd></div>}
        <div data-fade-unit><dt className="hud" lang="en">STACK</dt><dd><ProjectTags tags={project.tags} /></dd></div>
      </dl>
      <Pipeline stages={project.stages} />
      <div className="project-actions action-row" data-fade-unit>
        {project.demoUrl && <DemoButton href={project.demoUrl} />}
        <ExternalButton href={project.githubUrl}>GitHub</ExternalButton>
        <a className="text-action architecture-link" href={projectHref(project)} aria-label={project.name + " 架构说明"} onClick={(event) => onOpen(event, project)}>
          架构拆解 <ArrowRight size={14} strokeWidth={1.5} absoluteStrokeWidth aria-hidden="true" />
        </a>
      </div>
    </article>
  );
}
