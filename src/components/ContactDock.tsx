import { projects, site } from "../data/site";
import { ExternalButton } from "./Actions";
import { GithubCopy } from "./GithubCopy";
import { ExternalArrow } from "./icons/ExternalArrow";

export function ContactDock() {
  return (
    <section className="contact-card graphite" aria-labelledby="contact-title">
      <div>
        <h2 id="contact-title" className="section-title"><span>合作交流或技术探讨，</span><wbr />从 GitHub 开始。</h2>
        <p className="contact-url select-all font-mono" lang="en">{site.githubLabel}</p>
      </div>
      <div className="contact-actions">
        <div className="action-row">
          <GithubCopy />
          <ExternalButton href={site.githubUrl}>打开 GitHub</ExternalButton>
        </div>
        <ul className="contact-issues" role="list">
          {projects.map((project) => (
            <li key={project.id}>
              <a className="text-action" href={project.issuesUrl} target="_blank" rel="noopener noreferrer" lang="en">
                {project.name} Issues <ExternalArrow />
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
