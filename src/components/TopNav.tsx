import { projects, site } from "../data/site";
import { BrandMark } from "./icons/BrandMark";
import { GithubMark } from "./icons/GithubMark";
import { ThemeToggle } from "./ThemeToggle";

export function TopNav() {
  return (
    <header className="site-header site-wrap">
      <a className="brand" href="#top" aria-label={site.name}>
        <BrandMark />
        <span>{site.name}</span>
      </a>

      <nav className="nav-links" aria-label="主导航">
        <a href="#top">首页</a>
        {projects.length > 0 && <a href="#projects">作品</a>}
        <a href="#about">关于</a>
      </nav>

      <div className="nav-actions">
        <a className="pill pill-outline nav-github" href={site.githubUrl} target="_blank" rel="noopener noreferrer" aria-label="GitHub 主页">
          <GithubMark />
        </a>
        <ThemeToggle />
      </div>
    </header>
  );
}
