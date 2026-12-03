import { site } from "../data/site";
import { BrandMark } from "./icons/BrandMark";
import { GithubMark } from "./icons/GithubMark";
import { ThemeToggle } from "./ThemeToggle";

export function TopNav() {
  return (
    <header className="site-header site-wrap">
      <a className="brand" href="#top">
        <BrandMark />
        <span>{site.name}</span>
      </a>

      <nav className="nav-links" aria-label="主导航">
        <a href="#top">首页</a>
        <a href="#projects">开源项目</a>
        <a href="#contact">联系</a>
      </nav>

      <div className="nav-actions">
        <a className="pill pill-outline nav-github" href={site.githubUrl} target="_blank" rel="noopener noreferrer" aria-label="GitHub 主页">
          <GithubMark />
          <span lang="en">GitHub</span>
        </a>
        <ThemeToggle />
      </div>
    </header>
  );
}
