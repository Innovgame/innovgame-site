import { Check, Copy } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { MouseEvent } from "react";
import { site } from "../data/site";
import { PillDisc } from "./Actions";

async function copyUrl(text: string, container: HTMLElement): Promise<boolean> {
  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // A restricted Clipboard API can still allow copying via a selection.
  }

  const previousFocus = document.activeElement;
  const source = document.createElement("textarea");
  source.value = text;
  source.readOnly = true;
  source.tabIndex = -1;
  source.className = "sr-only";
  container.append(source);

  try {
    source.focus({ preventScroll: true });
    source.select();
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    source.remove();
    if (previousFocus instanceof HTMLElement) previousFocus.focus({ preventScroll: true });
  }
}

export function GithubCopy() {
  const [copied, setCopied] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const urlField = useRef<HTMLInputElement>(null);
  const resetTimer = useRef<number | undefined>(undefined);
  const copyPending = useRef(false);
  const dialogTitle = useId();

  useEffect(() => () => window.clearTimeout(resetTimer.current), []);

  async function handleCopy(event: MouseEvent<HTMLButtonElement>) {
    if (copyPending.current) return;
    copyPending.current = true;
    const container = event.currentTarget.closest<HTMLDialogElement>("dialog[open]") ?? document.body;
    const success = await copyUrl(site.githubUrl, container);
    copyPending.current = false;

    if (!dialog.current) return;
    window.clearTimeout(resetTimer.current);
    setCopied(success);

    if (success) {
      resetTimer.current = window.setTimeout(() => setCopied(false), 1600);
    } else {
      if (!dialog.current.open) dialog.current.showModal();
      urlField.current?.focus();
      urlField.current?.select();
    }
  }

  return (
    <>
      <button
        type="button"
        className={"pill flip-pill copy-button" + (copied ? " is-copied" : "")}
        aria-label="复制 GitHub 链接"
        onClick={handleCopy}
      >
        <PillDisc>
          <span className="copy-symbol">
            <Copy size={15} strokeWidth={1.7} />
            <Check size={16} strokeWidth={2} />
          </span>
        </PillDisc>
        <span>{copied ? "已复制" : "复制 GitHub 链接"}</span>
      </button>
      <span className="sr-only" role="status" aria-live="polite">{copied ? "GitHub 链接已复制" : ""}</span>

      <dialog className="copy-dialog" ref={dialog} aria-labelledby={dialogTitle}>
        <h2 id={dialogTitle} className="tile-title">手动复制 GitHub 链接</h2>
        <input
          ref={urlField}
          className="copy-url font-mono"
          aria-label="GitHub 主页地址"
          type="text"
          readOnly
          spellCheck={false}
          value={site.githubUrl}
        />
        <form method="dialog">
          <button className="pill pill-outline">关闭</button>
        </form>
      </dialog>
    </>
  );
}
