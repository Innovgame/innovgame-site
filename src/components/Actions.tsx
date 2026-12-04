import { Play } from "lucide-react";
import type { ReactNode } from "react";
import { ExternalArrow } from "./icons/ExternalArrow";
import { GithubMark } from "./icons/GithubMark";

export function Sep() {
  return <span className="sep" aria-hidden="true">/</span>;
}

export function Fraction({ index, total, className = "" }: { index: string; total: string; className?: string }) {
  return (
    <p className={"fraction " + className} lang="en" data-reveal data-fade-unit aria-label={index + " / " + total}>
      <span>{index}</span><span className="fraction-total"><Sep />{total}</span>
    </p>
  );
}

export function ExternalButton({ href, children, mark = false }: {
  href: string;
  children: ReactNode;
  mark?: boolean;
}) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="pill pill-outline">
      {mark && <GithubMark />}
      {children}
      <ExternalArrow size={16} />
    </a>
  );
}

export function PillDisc({ children }: { children: ReactNode }) {
  return <span className="pill-disc" aria-hidden="true">{children}</span>;
}

export function DemoButton({ href }: { href: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="pill flip-pill" lang="en">
      <PillDisc><Play size={16} fill="currentColor" strokeWidth={1.5} absoluteStrokeWidth /></PillDisc>
      Live Demo
    </a>
  );
}
