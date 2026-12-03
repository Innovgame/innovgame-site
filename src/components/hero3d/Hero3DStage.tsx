import { Move, RotateCcw } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { KeyboardEvent, RefObject } from "react";
import { site } from "../../data/site";
import type { ProjectId } from "../../data/site";
import { createStageLayout, wordWidth } from "./stageLayout";
import type { StageController } from "./stageScene";
import { chapters, modeLabels, modes } from "./story";
import type { DisplayMode, SceneInput } from "./story";
import type { StoryController } from "./storyScroll";

const formatCount = new Intl.NumberFormat("en-US");
const dialTicks = Array.from({ length: 17 }, (_, index) => {
  const angle = Math.PI * index / 16;
  const inner = index % 4 === 0 ? 10 : 13;
  const outer = 17;
  return {
    x1: 20 - inner * Math.cos(angle), y1: 20 - inner * Math.sin(angle),
    x2: 20 - outer * Math.cos(angle), y2: 20 - outer * Math.sin(angle),
  };
});

function StaticSculpture() {
  return (
    <svg className="stage-fallback-model" viewBox="0 0 720 720" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="fallback-alloy" x1="196" y1="147" x2="528" y2="553" gradientUnits="userSpaceOnUse">
          <stop stopColor="#B0BBCA" />
          <stop offset=".28" stopColor="#4D5869" />
          <stop offset=".55" stopColor="#202634" />
          <stop offset=".76" stopColor="#818B99" />
          <stop offset="1" stopColor="#303946" />
        </linearGradient>
        <radialGradient id="fallback-heat">
          <stop stopColor="#FFB980" stopOpacity=".72" />
          <stop offset="1" stopColor="#F26A2E" stopOpacity="0" />
        </radialGradient>
        <pattern id="fallback-ticks" width="11" height="11" patternUnits="userSpaceOnUse">
          <path d="M0 0H3M0 0V3" stroke="currentColor" strokeOpacity=".35" />
        </pattern>
        <path id="fallback-knot" d="M358 218c-84-133-235-56-217 53 18 104 206 129 231 3 29-146 200-133 220 2 18 121-139 162-199 99-65-69-175-50-200 30-35 112 94 178 180 113 76-58 70-173-15-300Z" />
      </defs>
      <circle cx="360" cy="360" r="255" stroke="currentColor" strokeOpacity=".25" strokeDasharray="1 10" />
      <circle cx="360" cy="360" r="226" stroke="currentColor" strokeOpacity=".16" />
      <ellipse cx="360" cy="360" rx="332" ry="126" transform="rotate(-24 360 360)" stroke="currentColor" strokeOpacity=".55" />
      <ellipse cx="360" cy="360" rx="302" ry="161" transform="rotate(48 360 360)" stroke="currentColor" strokeOpacity=".35" />
      <path d="M144 490c113 27 375-117 423-221M487 258c39 53 63 105 72 153" stroke="var(--signal)" strokeWidth="2" />
      <circle cx="360" cy="360" r="125" fill="url(#fallback-heat)" />
      <path d="m359 307 47 57-48 55-44-55 45-57Zm0 0 1 92m-46-35 46 35 46-35m-48 55 2-20" stroke="#FF9A66" strokeWidth="1.5" />
      <use href="#fallback-knot" stroke="#111721" strokeWidth="65" strokeLinejoin="round" />
      <use href="#fallback-knot" stroke="url(#fallback-alloy)" strokeWidth="60" strokeLinejoin="round" />
      <use href="#fallback-knot" stroke="url(#fallback-ticks)" strokeWidth="55" strokeLinejoin="round" />
      <use href="#fallback-knot" stroke="#C6D3DC" strokeWidth="1.5" strokeOpacity=".85" />
      <use href="#fallback-knot" stroke="var(--signal)" strokeWidth="2" strokeDasharray="40 167 15 195" />
      <path d="M78 360h68m429 0h69M360 78v36m0 490v35" stroke="currentColor" strokeOpacity=".5" />
      <circle cx="618" cy="255" r="4" fill="#F26A2E" />
      <circle cx="154" cy="456" r="3" fill="#F26A2E" />
    </svg>
  );
}

export function Hero3DStage({ project, preview, story }: {
  project: ProjectId | null;
  preview: ProjectId | null;
  story: RefObject<StoryController | null>;
}) {
  const [mode, setMode] = useState<DisplayMode>("AUTO");
  const [chapter, setChapter] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  const input = useRef<SceneInput>({ mode, project, preview });
  const chapterRef = useRef(0);
  const stage = useRef<StageController | null>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const fallback = useRef<HTMLDivElement>(null);
  const callout = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLElement>(null);
  const bearing = useRef<HTMLSpanElement>(null);
  const readout = useRef<HTMLSpanElement>(null);
  const engine = useRef<HTMLSpanElement>(null);
  const vertices = useRef<HTMLElement>(null);
  const chunks = useRef<HTMLElement>(null);
  const selected = modes.indexOf(mode);

  useLayoutEffect(() => {
    Object.assign(input.current, { mode, project, preview });
    story.current?.invalidate();
  }, [mode, project, preview, story]);

  useEffect(() => {
    const host = canvas.current;
    const pin = callout.current;
    const timeline = story.current;
    const stillImage = fallback.current;
    if (!host || !pin || !timeline || !stillImage) return;
    let active = true;
    let webglReady = false;
    let controller: StageController | undefined;
    const fallbackLayout = createStageLayout(timeline.root);

    let railProgress = NaN;
    const unsubscribe = timeline.subscribe((frame) => {
      if (railProgress !== frame.progress) {
        railProgress = frame.progress;
        rail.current?.style.setProperty("--story-progress", (100 * railProgress).toFixed(2) + "%");
      }
      if (chapterRef.current !== frame.chapter) {
        chapterRef.current = frame.chapter;
        setChapter(frame.chapter);
      }
      controller?.draw(frame, input.current);
      if (!webglReady) {
        const { sculpture, word, wordOpacity } = fallbackLayout(frame, input.current.project);
        const px = (value: number) => value.toFixed(2) + "px";
        stillImage.style.setProperty("--fallback-x", px((sculpture.left + sculpture.right) / 2));
        stillImage.style.setProperty("--fallback-y", px((sculpture.top + sculpture.bottom) / 2));
        stillImage.style.setProperty("--fallback-size", px(Math.min(sculpture.right - sculpture.left, sculpture.bottom - sculpture.top)));
        stillImage.style.setProperty("--fallback-word-x", px((word.left + word.right) / 2));
        stillImage.style.setProperty("--fallback-word-y", px((word.top + word.bottom) / 2));
        stillImage.style.setProperty("--fallback-word-size", px(wordWidth(word) * .46));
        stillImage.style.setProperty("--fallback-word-opacity", wordOpacity.toFixed(3));
      }
    });

    function unavailable() {
      if (!active) return;
      webglReady = false;
      controller = undefined;
      stage.current = null;
      timeline?.finishIntro();
      setStatus("unavailable");
    }

    const loadFrame = requestAnimationFrame(() => {
      void import("./stageScene").then(({ mountStage }) => {
        if (!active) return;
        controller = mountStage(host, pin, timeline, {
          ready(stats) {
            if (!active) return;
            webglReady = true;
            if (engine.current) engine.current.textContent = "WEBGL2 · THREE r" + stats.revision;
            if (vertices.current) vertices.current.textContent = formatCount.format(stats.vertices);
            if (chunks.current) chunks.current.textContent = formatCount.format(stats.chunks);
            timeline.beginIntro(stats.triangles);
            setStatus("ready");
          },
          readout(label, azimuth, elevation) {
            if (readout.current && readout.current.textContent !== label) readout.current.textContent = label;
            const angles = "AZ " + azimuth.toString().padStart(3, "0") + "° · EL " + elevation + "°";
            if (bearing.current && bearing.current.textContent !== angles) bearing.current.textContent = angles;
          },
          unavailable,
        });
        stage.current = controller ?? null;
        timeline.invalidate();
      }).catch(unavailable);
    });

    return () => {
      active = false;
      cancelAnimationFrame(loadFrame);
      unsubscribe();
      controller?.dispose();
      stage.current = null;
    };
  }, [story]);

  function onModeKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    let next: number;
    switch (event.key) {
      case "ArrowRight": case "ArrowDown": next = (selected + 1) % modes.length; break;
      case "ArrowLeft": case "ArrowUp": next = (selected + modes.length - 1) % modes.length; break;
      case "Home": next = 0; break;
      case "End": next = modes.length - 1; break;
      default: return;
    }
    event.preventDefault();
    setMode(modes[next]);
    event.currentTarget.querySelectorAll<HTMLButtonElement>("[role=radio]")[next]?.focus();
  }

  return (
    <>
      <div className="full-stage" data-status={status} data-chapter={chapter} aria-hidden="true">
        <div ref={fallback} className="stage-fallback">
          <span className="stage-fallback-word">{site.owner}</span>
          <StaticSculpture />
        </div>
        <div ref={canvas} className="stage-canvas" />
      </div>

      <div className="viewfinder" data-status={status} data-chapter={chapter}>
        <div className="viewfinder-frame" aria-hidden="true">
          <i /><i /><i /><i />
          <div className="viewfinder-ruler" />
        </div>
        <div className="viewport-mode" lang="en" aria-hidden="true">
          <span className="viewport-signal" /><span ref={readout} />
        </div>
        <div className="viewport-data" lang="en">
          <span ref={engine} />
          <dl aria-label="核心雕塑几何">
            <div><dt>VERTS</dt><dd ref={vertices} /></div>
            <div><dt>CHUNKS</dt><dd ref={chunks} /></div>
          </dl>
        </div>
        <div className="viewport-bearing" lang="en" aria-hidden="true">
          <span ref={bearing} />
          <span className="viewport-drag"><Move size={13} strokeWidth={1.5} /> DRAG</span>
        </div>
        {status === "unavailable" && <p className="sr-only" role="status">{site.name}已切换为静态雕塑展示。</p>}
      </div>

      <div ref={callout} className="callout-pin" aria-hidden="true" lang="en">
        <div className="callout-anchor">
          <span className="callout-dot" />
          <svg className="callout-line" width="1" height="1" fill="none">
            <path pathLength="1" />
          </svg>
        </div>
        <span className="callout-label" />
      </div>

      <nav ref={rail} className="chapter-rail" aria-label="镜头章节">
        <ol>
          {chapters.map(({ id, label, title }, index) => (
            <li key={id}>
              <a href={"#" + id} aria-label={title} aria-current={chapter === index ? "location" : undefined}>
                <span className="chapter-number">0{index + 1}</span>
                <span className="chapter-label" lang="en">{label}</span>
                <span className="chapter-tick" aria-hidden="true" />
              </a>
            </li>
          ))}
        </ol>
      </nav>

      {status !== "unavailable" && (
        <div className="camera-dock" data-index={selected}>
          <svg className="camera-dial" viewBox="0 0 40 25" aria-hidden="true">
            {dialTicks.map((line, index) => <line {...line} key={index} />)}
            <path className="camera-needle" d="M20 20V2" /><circle cx="20" cy="20" r="2" />
          </svg>
          <div className="mode-switch" role="radiogroup" aria-label="显示模式" onKeyDown={onModeKeyDown}>
            {modes.map((value) => (
              <button
                type="button"
                key={value}
                role="radio"
                lang="en"
                aria-label={value === "AUTO" ? value : modeLabels[value]}
                aria-checked={mode === value}
                tabIndex={mode === value ? 0 : -1}
                onClick={() => setMode(value)}
              >{value}</button>
            ))}
          </div>
          <button className="camera-reset" type="button" aria-label="重置视角" title="重置视角" onClick={() => stage.current?.resetView()}>
            <RotateCcw size={16} strokeWidth={1.65} aria-hidden="true" />
          </button>
        </div>
      )}
    </>
  );
}
