import { ArrowDown, ArrowUp } from "lucide-react";
import { Fragment, useEffect, useRef } from "react";
import type { MouseEvent, RefObject } from "react";
import { projects, projectSide, site } from "../data/site";
import type { Project } from "../data/site";
import { ExternalButton, PillDisc, Sep } from "./Actions";
import { ContactDock } from "./ContactDock";
import { BrandMark } from "./icons/BrandMark";
import { ProjectCard } from "./ProjectCard";
import { chapterCountLabel, projectChapters } from "./hero3d/story";
import type { StageStats } from "./hero3d/story";

type OverviewProps = {
  triangles: RefObject<HTMLElement | null>;
  stats: StageStats | null;
  onOpen(event: MouseEvent<HTMLAnchorElement>, project: Project): void;
};

function EngineeringStamp() {
  const stamp = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const element = stamp.current;
    const hero = element?.closest("section");
    if (!hero || !element) return;
    const observer = new IntersectionObserver(([entry]) => {
      element.toggleAttribute("data-spinning", entry.isIntersecting);
    });
    observer.observe(hero);
    return () => observer.disconnect();
  }, []);

  return (
    <svg ref={stamp} className="hero-stamp" viewBox="0 0 128 128" aria-hidden="true">
      <defs>
        <path id="hero-stamp-type" d="M64 20a44 44 0 1 1 0 88a44 44 0 1 1 0-88" />
      </defs>
      <g className="hero-stamp-ring">
        <circle cx="64" cy="64" r="60" strokeDasharray="1 5" />
        <circle cx="64" cy="64" r="32" />
        <text lang="en" textLength="264"><textPath href="#hero-stamp-type">3MF · MQLT · TYPESCRIPT · MIT · WEB 3D · </textPath></text>
      </g>
      <path className="hero-stamp-mark" d="M64 51v26m-13-13h26m-22-9 18 18m0-18-18 18" />
      <circle className="hero-stamp-center" cx="64" cy="64" r="3" />
    </svg>
  );
}

function Transit() {
  return <div className="transit" aria-hidden="true" />;
}

function ActMeta({ label, index }: { label: string; index: string }) {
  return (
    <div className="act-meta" data-fade-unit>
      <span className="hud" lang="en">{label}</span>
      <span className="hud" lang="en">NO. {index}<Sep />{chapterCountLabel}</span>
    </div>
  );
}

export function Overview({ triangles, stats, onOpen }: OverviewProps) {
  return (
    <>
      <section id="top" className="story-act story-act--intro" data-story-act aria-labelledby="site-title">
        <div className="site-wrap story-frame hero-frame">
          <div className="hero-meta hud" lang="en">
            <span className="hero-eyebrow">FULL-STACK<Sep />TYPESCRIPT<Sep />WEB 3D</span>
            <span>NO. 01<Sep />{chapterCountLabel} — TREFOIL KNOT</span>
          </div>
          <div data-slot="hero" aria-hidden="true" />
          <EngineeringStamp />
          <div className="hero-hud" data-story-copy>
            <div className="hero-copy">
              <h1 id="site-title" className="hero-title hero-intro-item" data-fade-unit><span>{site.owner}</span><span>{site.subtitle}</span></h1>
              <p className="hero-intro lead hero-intro-item" data-fade-unit>{site.bio}</p>
              <div className="hero-actions action-row hero-intro-item" data-fade-unit>
                {projects.length > 0 && <a className="pill flip-pill" href="#projects">
                  <PillDisc><ArrowDown size={16} strokeWidth={1.5} absoluteStrokeWidth /></PillDisc>
                  看开源作品
                </a>}
                <ExternalButton href={site.githubUrl} mark>GitHub</ExternalButton>
              </div>
            </div>
            <div className="hero-metrics" data-fade-unit>
              <p className="hero-triangles" lang="en" aria-label="模型三角面数">
                <strong ref={triangles}>—</strong><span className="hud">TRIS</span>
              </p>
              <p className="viewport-data hud" lang="en">
                <span className="viewport-loading">LOADING WEBGL2 GEOMETRY</span>
                <span className="viewport-stats">
                  VERTS {stats?.vertices.toLocaleString("en-US") ?? "—"}<Sep />CHUNKS {stats?.chunks ?? "—"}
                  <span className="engine-readout">WEBGL2 · THREE r{stats?.revision ?? "187"}</span>
                </span>
              </p>
              <p className="scroll-hint hud-zh">向下滚动，雕塑随镜展开 <ArrowDown size={14} strokeWidth={1.5} absoluteStrokeWidth aria-hidden="true" /></p>
            </div>
            <div className="hero-details hero-intro-item" data-fade-unit>
              <p className="hero-tags">{site.tags.map((tag, index) => <Fragment key={tag}>{index > 0 && <Sep />}{tag}</Fragment>)}</p>
              <p className="hero-control-hint hud-zh"><span>拖拽转动核心<Sep />点击切换视图</span></p>
            </div>
          </div>
        </div>
      </section>

      {projects.length > 0 && (
        <>
          <Transit />
          <section id="projects" aria-labelledby="projects-title">
            {projects.map((project, index) => {
              const chapter = projectChapters[index];
              return (
                <Fragment key={project.id}>
                  {index > 0 && <Transit />}
                  <section id={index === 0 ? project.name : chapter.id} className="story-act story-act--project" data-story-act data-side={projectSide(index)} aria-labelledby={project.name + "-title"}>
                    <div className="site-wrap story-frame split-frame">
                      <div className="chapter-copy" data-story-copy>
                        <header className="project-intro">
                          <ActMeta label={index === 0 ? "SELECTED WORK" : "OPEN SOURCE"} index={String(index + 2).padStart(2, "0")} />
                          {index === 0 && <h2 id="projects-title" className="section-title" data-reveal data-fade-unit>开源作品</h2>}
                        </header>
                        <ProjectCard project={project} index={index} onOpen={onOpen} />
                      </div>
                      <div data-slot={chapter.slot} aria-hidden="true" />
                    </div>
                  </section>
                </Fragment>
              );
            })}
          </section>
        </>
      )}

      <Transit />
      <section id="about" className="story-act story-act--contact" data-story-act aria-labelledby="contact-title">
        <div className="site-wrap story-frame contact-frame">
          <div data-slot="contact" aria-hidden="true" />
          <div className="contact-bottom" data-story-copy>
            <ActMeta label="ABOUT" index={chapterCountLabel} />
            <ContactDock />
            <footer className="site-footer" data-fade-unit>
              <div>
                <BrandMark />
                <span>© {site.year} {site.name} · 个人技术记录</span>
              </div>
              <a className="text-action" href="#top">返回顶部 <ArrowUp size={14} strokeWidth={1.5} absoluteStrokeWidth aria-hidden="true" /></a>
            </footer>
          </div>
        </div>
      </section>
    </>
  );
}
