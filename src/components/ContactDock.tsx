import { site } from "../data/site";
import { ExternalButton } from "./Actions";
import { SiteAddressCopy } from "./SiteAddressCopy";

export function ContactDock() {
  return (
    <div className="contact-content">
      <div>
        <h2 id="contact-title" className="section-title" data-reveal data-fade-unit>持续折腾，<br />把想法做成工具。</h2>
        <p className="lead contact-description" data-fade-unit>这里记录橙子在 Web 3D 几何处理、TypeScript 工具库与 AI 辅助工程上的开源实践，更多项目持续整理中。</p>
      </div>
      <div className="contact-actions">
        <div className="action-row" data-fade-unit>
          <ExternalButton href={site.githubUrl}>开源仓库</ExternalButton>
          <SiteAddressCopy />
        </div>
      </div>
    </div>
  );
}
