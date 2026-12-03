import { ArrowDown, ArrowUp } from "lucide-react";
import type { MouseEvent, RefObject } from "react";
import { focusAreas, projects, site } from "../data/site";
import type { Project, ProjectId } from "../data/site";
import { ExternalButton, PillDisc } from "./Actions";
import { ContactDock } from "./ContactDock";
import { BrandMark } from "./icons/BrandMark";
import { ProjectCard } from "./ProjectCard";

type OverviewProps = {
  triangles: RefObject<HTMLElement | null>;
  onOpen(event: MouseEvent<HTMLAnchorElement>, project: Project): void;
  onHover(project: ProjectId | null): void;
  onFocus(project: ProjectId | null): void;
};

function EngineeringStamp() {
  return (
    <svg className="hero-stamp" viewBox="0 0 128 128" aria-hidden="true">
      <defs>
        <path id="hero-stamp-type" d="M64 20a44 44 0 1 1 0 88a44 44 0 1 1 0-88" />
      </defs>
      <g className="hero-stamp-ring">
        <circle cx="64" cy="64" r="60" strokeDasharray="1 5" />
        <circle cx="64" cy="64" r="32" />
        <text lang="en" textLength="270"><textPath href="#hero-stamp-type">WEB 3D · TYPESCRIPT · MIT · OPEN SOURCE · </textPath></text>
      </g>
      <path className="hero-stamp-mark" d="M64 51v26m-13-13h26m-22-9 18 18m0-18-18 18" />
      <circle className="hero-stamp-center" cx="64" cy="64" r="3" />
    </svg>
  );
}

export function Overview({ triangles, onOpen, onHover, onFocus }: OverviewProps) {
  return (
    <>
      <section className="story-act story-act--intro" data-story-act aria-labelledby="site-title">
        <div className="site-wrap story-frame hero-frame">
          <div className="hero-meta dial-type" lang="en">
            <span>FULL-STACK / WEB 3D / THREE.JS</span>
            <span>NO. 01 OF 04 / 3MF CORE</span>
          </div>
          <div className="hero-stage" aria-hidden="true">
            <div data-slot="word" />
            <div data-slot="hero" />
            <EngineeringStamp />
          </div>
          <div className="hero-hud">
            <div className="hero-copy">
              <h1 id="site-title" className="hero-title hero-intro-item">{site.name}</h1>
              <p className="hero-intro hero-intro-item">{site.bio}</p>
              <div className="hero-actions action-row hero-intro-item">
                <a className="pill flip-pill" href="#projects">
                  <PillDisc><ArrowDown size={17} strokeWidth={2} /></PillDisc>
                  浏览开源项目
                </a>
                <ExternalButton href={site.githubUrl} mark>GitHub 主页</ExternalButton>
              </div>
            </div>
            <div className="hero-metrics hero-intro-item">
              <p className="hero-triangles" lang="en" aria-label="核心雕塑三角面数">
                <strong ref={triangles}>—</strong><span className="dial-type">TRIS</span>
              </p>
              <p className="scroll-hint">滚动探索，核心随镜演进 <ArrowDown size={13} aria-hidden="true" /></p>
            </div>
            <div className="hero-details hero-intro-item">
              <ul className="hero-tags" role="list">
                <li>{focusAreas[0].label}</li>
                <li>{focusAreas[1].label}</li>
                <li>MIT 开源</li>
              </ul>
              <p className="hero-control-hint">拖拽旋转 / 点击切换模式</p>
            </div>
          </div>
        </div>
      </section>

      <section className="story-act story-act--scan" data-story-act aria-labelledby="projects-title">
        <div className="site-wrap story-frame project-frame">
          <div className="chapter-copy">
            <header className="project-intro">
              <h2 id="projects-title" className="section-title">开源作品集</h2>
            </header>
            <ProjectCard project={projects[0]} onOpen={onOpen} onHover={onHover} onFocus={onFocus} />
          </div>
          <div data-slot="scan" aria-hidden="true" />
        </div>
      </section>

      <section className="story-act story-act--quilt" data-story-act aria-labelledby="meshquilt-title">
        <div className="site-wrap story-frame project-frame">
          <div data-slot="quilt" aria-hidden="true" />
          <div className="chapter-copy">
            <ProjectCard project={projects[1]} onOpen={onOpen} onHover={onHover} onFocus={onFocus} />
          </div>
        </div>
      </section>

      <section className="story-act story-act--contact" data-story-act aria-labelledby="contact-title">
        <div className="site-wrap story-frame contact-frame">
          <div data-slot="contact" aria-hidden="true" />
          <div className="contact-bottom">
            <ContactDock />
            <footer className="site-footer">
              <div>
                <BrandMark />
                <span>© {site.year} {site.name}</span>
              </div>
              <a className="text-action" href="#top">回到顶部 <ArrowUp size={14} aria-hidden="true" /></a>
            </footer>
          </div>
        </div>
      </section>
    </>
  );
}
