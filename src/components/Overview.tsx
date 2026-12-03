import { ArrowDown, ArrowUp } from "lucide-react";
import type { MouseEvent } from "react";
import { focusAreas, projects, site } from "../data/site";
import type { Project, ProjectId } from "../data/site";
import { ExternalButton, PillDisc } from "./Actions";
import { ContactDock } from "./ContactDock";
import { BrandMark } from "./icons/BrandMark";
import { ProjectCard } from "./ProjectCard";

type OverviewProps = {
  onOpen(event: MouseEvent<HTMLAnchorElement>, project: Project): void;
  onHover(project: ProjectId | null): void;
  onFocus(project: ProjectId | null): void;
};

export function Overview({ onOpen, onHover, onFocus }: OverviewProps) {
  return (
    <>
      <section className="story-act story-act--intro" data-story-act aria-labelledby="site-title">
        <div className="site-wrap story-frame">
          <div className="hero-copy">
            <p className="dial-type hero-eyebrow" lang="en"><span aria-hidden="true" />Full-Stack · Web 3D · AI</p>
            <h1 id="site-title" className="hero-title">
              <span>{site.owner}</span>
              <span>{site.subtitle}</span>
            </h1>
            <p className="hero-intro">{site.bio}</p>
            <div className="hero-actions action-row">
              <a className="pill flip-pill" href="#projects">
                <PillDisc><ArrowDown size={17} strokeWidth={2} /></PillDisc>
                浏览开源项目
              </a>
              <ExternalButton href={site.githubUrl} mark>GitHub 主页</ExternalButton>
            </div>
            <ul className="hero-tags" role="list">
              <li>{focusAreas[0].label}</li>
              <li>{focusAreas[1].label}</li>
              <li>MIT 开源</li>
            </ul>
          </div>
        </div>
      </section>

      <section className="story-act story-act--scan" data-story-act aria-labelledby="projects-title">
        <div className="site-wrap story-frame">
          <div className="chapter-copy">
            <header className="project-intro">
              <h2 id="projects-title" className="section-title">开源作品集</h2>
              <p className="section-copy">浏览器优先的 TypeScript 3D 解析器与网格编解码工具 · MIT 协议</p>
            </header>
            <ProjectCard project={projects[0]} onOpen={onOpen} onHover={onHover} onFocus={onFocus} />
          </div>
        </div>
      </section>

      <section className="story-act story-act--quilt" data-story-act aria-labelledby="meshquilt-title">
        <div className="site-wrap story-frame">
          <div className="chapter-copy">
            <ProjectCard project={projects[1]} onOpen={onOpen} onHover={onHover} onFocus={onFocus} />
          </div>
        </div>
      </section>

      <section className="story-act story-act--contact" data-story-act aria-labelledby="contact-title">
        <div className="site-wrap contact-frame">
          <ContactDock />
          <footer className="site-footer">
            <div>
              <BrandMark />
              <span>© {site.year} {site.name}</span>
            </div>
            <div>
              <span lang="en">MIT Open Source · Vite · React · Tailwind</span>
              <a className="text-action" href="#top">回到顶部 <ArrowUp size={14} aria-hidden="true" /></a>
            </div>
          </footer>
        </div>
      </section>
    </>
  );
}
