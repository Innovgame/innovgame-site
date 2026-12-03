import { Play } from "lucide-react";
import type { ReactNode } from "react";
import { ExternalArrow } from "./icons/ExternalArrow";
import { GithubMark } from "./icons/GithubMark";

export function ExternalButton({ href, children, mark = false }: {
  href: string;
  children: ReactNode;
  mark?: boolean;
}) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="pill pill-outline">
      {mark && <GithubMark />}
      {children}
      <ExternalArrow />
    </a>
  );
}

export function PillDisc({ children }: { children: ReactNode }) {
  return <span className="pill-disc" aria-hidden="true">{children}</span>;
}

export function DemoButton({ href }: { href: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="pill flip-pill" lang="en">
      <PillDisc><Play size={14} fill="currentColor" /></PillDisc>
      Live Demo
    </a>
  );
}
