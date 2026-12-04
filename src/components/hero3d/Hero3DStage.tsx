import { RotateCcw } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { KeyboardEvent, RefObject } from "react";
import { projectSide } from "../../data/site";
import { compactLabQuery, formatTriangles, LabDock, partNumber, partWorker } from "./LabDock";
import type { LabReadout } from "./LabDock";
import type { StageController } from "./stageScene";
import type { StageBox } from "./stageLayout";
import { chapterMode, chapters, closingChapterIndex, defaultF3mfDemo, defaultMqltDemo, modeLabels, modes, projectChapterIndex } from "./story";
import type { DisplayMode, F3mfDemoState, MqltDemoState, QuantMode, SceneInput, StageStats, StageTelemetry } from "./story";
import type { StoryController } from "./storyScroll";

// Start fetching both stage chunks while the application mounts.
const stageModulePromise = typeof window === "undefined" ? undefined : import("./stageScene");
void stageModulePromise?.catch(() => {});
const motionQuery = "(prefers-reduced-motion: reduce)";

const dialTicks = Array.from({ length: 17 }, (_, index) => {
  const angle = Math.PI * index / 16;
  const inner = index % 4 === 0 ? 10 : 13;
  const outer = 17;
  return {
    x1: 20 - inner * Math.cos(angle), y1: 20 - inner * Math.sin(angle),
    x2: 20 - outer * Math.cos(angle), y2: 20 - outer * Math.sin(angle),
  };
});

function positionBackdrop(element: HTMLElement, { left, right, top, bottom }: StageBox) {
  element.style.setProperty("--fallback-x", ((left + right) / 2).toFixed(2) + "px");
  element.style.setProperty("--fallback-y", ((top + bottom) / 2).toFixed(2) + "px");
  element.style.setProperty("--fallback-size", Math.max(0, Math.min(right - left, bottom - top)).toFixed(2) + "px");
}

function StageReticle() {
  return (
    <div className="stage-reticle">
      <svg viewBox="0 0 200 200" fill="none">
        <circle className="stage-reticle-outer" cx="100" cy="100" r="98" stroke="currentColor" strokeOpacity=".22" strokeDasharray="2 5" vectorEffect="non-scaling-stroke" />
        <circle cx="100" cy="100" r="73" stroke="currentColor" strokeOpacity=".14" vectorEffect="non-scaling-stroke" />
        <circle className="stage-reticle-scan" cx="100" cy="100" r="73" stroke="var(--signal)" strokeWidth="2" strokeLinecap="round" pathLength="60" strokeDasharray="10 50" vectorEffect="non-scaling-stroke" />
      </svg>
      <span className="stage-reticle-core" />
      <span className="stage-reticle-label hud" lang="en">INITIALIZING 3D STAGE</span>
    </div>
  );
}

function StaticSculpture() {
  return (
    <svg className="stage-fallback-model" viewBox="0 0 720 720" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="fallback-alloy" x1="196" y1="147" x2="528" y2="553" gradientUnits="userSpaceOnUse">
          <stop style={{ stopColor: "var(--fb-a0)" }} />
          <stop offset=".28" style={{ stopColor: "var(--fb-a1)" }} />
          <stop offset=".55" style={{ stopColor: "var(--fb-a2)" }} />
          <stop offset=".76" style={{ stopColor: "var(--fb-a3)" }} />
          <stop offset="1" style={{ stopColor: "var(--fb-a4)" }} />
        </linearGradient>
        <radialGradient id="fallback-heat">
          <stop stopColor="var(--instrument-needle)" stopOpacity=".72" />
          <stop offset="1" stopColor="var(--signal)" stopOpacity="0" />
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
      <path d="m359 307 47 57-48 55-44-55 45-57Zm0 0 1 92m-46-35 46 35 46-35m-48 55 2-20" stroke="var(--signal-ink)" strokeWidth="1.5" />
      <use href="#fallback-knot" style={{ stroke: "var(--fb-outline)" }} strokeWidth="65" strokeLinejoin="round" />
      <use href="#fallback-knot" stroke="url(#fallback-alloy)" strokeWidth="60" strokeLinejoin="round" />
      <use href="#fallback-knot" stroke="url(#fallback-ticks)" strokeWidth="55" strokeLinejoin="round" />
      <use href="#fallback-knot" style={{ stroke: "var(--fb-edge)" }} strokeWidth="1.5" strokeOpacity=".85" />
      <use href="#fallback-knot" stroke="var(--signal)" strokeWidth="2" strokeDasharray="40 167 15 195" />
      <path d="M78 360h68m429 0h69M360 78v36m0 490v35" stroke="currentColor" strokeOpacity=".5" />
      <circle cx="618" cy="255" r="4" fill="var(--signal)" />
      <circle cx="154" cy="456" r="3" fill="var(--signal)" />
    </svg>
  );
}

export function Hero3DStage({ project, story, onStats, onChapterChange }: {
  project: string | null;
  onStats(stats: StageStats | null): void;
  onChapterChange(chapter: number): void;
  story: RefObject<StoryController | null>;
}) {
  const [{ mode, announcement, sequence }, setControls] = useState<{
    mode: DisplayMode;
    announcement: string;
    sequence: number;
  }>({ mode: "AUTO", announcement: "", sequence: 0 });
  const [resetting, setResetting] = useState(false);
  const [chapter, setChapter] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  const [reduced, setReduced] = useState(() => typeof window !== "undefined" && window.matchMedia(motionQuery).matches);
  const [f3mf, setF3mf] = useState(() => defaultF3mfDemo(reduced));
  const [mqlt, setMqlt] = useState(() => ({ ...defaultMqltDemo }));
  const [chunkTriangles, setChunkTriangles] = useState<StageStats["chunkTriangles"]>([]);
  const [expanded, setExpanded] = useState(false);
  const input = useRef<SceneInput>({ mode, project, f3mf, mqlt });
  const latestTelemetry = useRef<StageTelemetry | null>(null);
  const labReadout = useRef<LabReadout>(null);
  const chapterRef = useRef(0);
  const stage = useRef<StageController | null>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const backdrop = useRef<HTMLDivElement>(null);
  const callout = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLElement>(null);
  const bearing = useRef<HTMLSpanElement>(null);
  const progress = useRef<HTMLDivElement>(null);
  const resetTimer = useRef<number | undefined>(undefined);
  const selected = modes.indexOf(mode);
  const effectiveMode = project !== null || mode === "AUTO"
    ? chapterMode(chapters[project ? projectChapterIndex(project) : chapter])
    : mode;
  const labHidden = status !== "ready" || project !== null || chapter === closingChapterIndex;
  const labPlacement = chapter === 0 ? "hero-top-right" : projectSide(chapter - 1) === "left" ? "stage-right" : "stage-left";

  function selectMode(next: DisplayMode | ((current: DisplayMode) => DisplayMode)) {
    setControls((current) => {
      const mode = typeof next === "function" ? next(current.mode) : next;
      if (mode === current.mode) return current;
      return {
        mode,
        announcement: mode === "AUTO" ? "已切换为自动显示模式" : `已切换为 ${modeLabels[mode]} 模式`,
        sequence: current.sequence + 1,
      };
    });
  }

  function resetView() {
    stage.current?.resetView();
    announce("已重置视角");
    setResetting(true);
    window.clearTimeout(resetTimer.current);
    resetTimer.current = window.setTimeout(() => setResetting(false), 340);
  }

  function announce(announcement: string) {
    setControls((current) => ({ ...current, announcement, sequence: current.sequence + 1 }));
  }

  function writeTelemetry(telemetry: StageTelemetry) {
    latestTelemetry.current = telemetry;
    labReadout.current?.(telemetry);
  }

  function changeF3mf(patch: Partial<F3mfDemoState>) {
    const next = { ...input.current.f3mf, ...patch };
    if (patch.engine && patch.engine !== input.current.f3mf.engine) {
      announce(patch.engine === "sax" ? "已切换到 SAX + Worker 并行流式解析" : "已切换到传统 DOM 单线程对照");
    }
    if (patch.selectedPart === null && input.current.f3mf.selectedPart !== null) announce("已取消选中分件");
    input.current.f3mf = next;
    setF3mf(next);
    story.current?.invalidate();
  }

  function changeMqlt(patch: Partial<MqltDemoState>) {
    const next = { ...input.current.mqlt, ...patch };
    input.current.mqlt = next;
    setMqlt(next);
    story.current?.invalidate();
  }

  function toggleScan() {
    const scan = input.current.f3mf;
    if (reduced) {
      const reducedStage = scan.reducedStage === "mid" ? "done" : "mid";
      changeF3mf({ reducedStage });
      announce(reducedStage === "done" ? "已显示解析完成阶段" : "已显示解析中间阶段");
    } else {
      changeF3mf({ runId: scan.runId + 1 });
      announce("已重跑 3MF 解析对比");
    }
  }

  function replayDecode() {
    changeMqlt({ decodeRunId: input.current.mqlt.decodeRunId + 1 });
    announce(reduced ? "4-Worker 并行解码已完成" : "已开始 4-Worker 并行解码");
  }

  function changeQuantMode(quantMode: QuantMode) {
    const current = input.current.mqlt;
    if (quantMode === "per-chunk" && current.split > 0.05) {
      changeMqlt({ quantMode, split: 0 });
      announce("已收拢分块并切换到独立裂边");
      return;
    }
    if (quantMode === current.quantMode) return;
    changeMqlt({ quantMode });
    announce(quantMode === "shared" ? "已切换到共享量化" : "已切换到独立裂边");
  }

  useEffect(() => () => window.clearTimeout(resetTimer.current), []);

  useEffect(() => {
    const motion = window.matchMedia(motionQuery);
    function syncMotion() {
      setReduced(motion.matches);
      if (motion.matches) {
        input.current.f3mf = { ...input.current.f3mf, reducedStage: "mid" };
        setF3mf(input.current.f3mf);
      }
      story.current?.invalidate();
    }
    motion.addEventListener("change", syncMotion);
    return () => motion.removeEventListener("change", syncMotion);
  }, [story]);

  useLayoutEffect(() => {
    const slot = document.querySelector<HTMLElement>('[data-slot="hero"]');
    if (slot && backdrop.current) positionBackdrop(backdrop.current, slot.getBoundingClientRect());
  }, []);

  useLayoutEffect(() => {
    Object.assign(input.current, { mode, project });
    story.current?.invalidate();
  }, [mode, project, story]);

  useEffect(() => {
    const host = canvas.current;
    const pin = callout.current;
    const timeline = story.current;
    const stageBackdrop = backdrop.current;
    if (!host || !pin || !timeline || !stageBackdrop || !stageModulePromise) return;
    let active = true;
    let controller: StageController | undefined;
    const compact = window.matchMedia(compactLabQuery);
    function collapseOnCompact() {
      if (compact.matches) setExpanded(false);
    }
    compact.addEventListener("change", collapseOnCompact);

    let railProgress = NaN;
    let labScroll = NaN;
    let lastBox: StageBox | undefined;
    const unsubscribe = timeline.subscribe((frame) => {
      if (frame.mobile && labScroll !== frame.scroll) {
        labScroll = frame.scroll;
        timeline.root.style.setProperty("--lab-scroll", labScroll + "px");
      }
      if (railProgress !== frame.progress) {
        railProgress = frame.progress;
        rail.current?.style.setProperty("--story-progress", String(railProgress));
        progress.current?.style.setProperty("--story-progress", String(railProgress));
      }
      if (chapterRef.current !== frame.chapter) {
        chapterRef.current = frame.chapter;
        setChapter(frame.chapter);
        collapseOnCompact();
        onChapterChange(frame.chapter);
      }
      const box = frame.drawerBox ?? frame.box;
      if (box !== lastBox) {
        lastBox = box;
        positionBackdrop(stageBackdrop, box);
      }
      controller?.draw(frame, input.current);
    });

    function unavailable() {
      if (!active) return;
      controller = undefined;
      stage.current = null;
      timeline?.finishStageReveal();
      setStatus("unavailable");
      onStats(null);
    }

    void stageModulePromise.then(({ mountStage }) => {
      if (!active) return;
      let partTriangles: StageStats["chunkTriangles"] = [];
      controller = mountStage(host, pin, timeline, {
        ready(stats) {
          if (!active) return;
          timeline.beginStageReveal(stats.triangles);
          partTriangles = stats.chunkTriangles;
          setChunkTriangles(partTriangles);
          onStats(stats);
          setStatus("ready");
        },
        readout(azimuth, elevation) {
          const angles = "AZ " + azimuth.toString().padStart(3, "0") + "° · EL " + elevation + "°";
          if (bearing.current && bearing.current.textContent !== angles) bearing.current.textContent = angles;
        },
        nextMode() {
          const effective = chapterMode(chapters[chapterRef.current]);
          selectMode((current) => {
            const next = (modes.indexOf(current === "AUTO" ? effective : current) + 1) % modes.length;
            return modes[current === "AUTO" && next === 0 ? 1 : next];
          });
        },
        pickPart(activeMode, chunkIndex) {
          if (activeMode === "3MF") {
            const selectedPart = input.current.f3mf.selectedPart === chunkIndex ? null : chunkIndex;
            changeF3mf({ selectedPart });
            if (selectedPart !== null) {
              const lane = input.current.f3mf.engine === "sax" ? `Worker ${partWorker(chunkIndex)}` : "主线程";
              announce(`已选中分件 ${partNumber(chunkIndex)}，${lane}，${formatTriangles(partTriangles[chunkIndex])} 三角面`);
            }
          } else {
            const { bits, quantMode, split } = input.current.mqlt;
            changeMqlt({ selectedChunk: chunkIndex });
            const quantization = quantMode === "shared" ? "共享量化严丝合缝" : split <= 0.25 ? "独立量化出现接缝裂边" : "独立量化";
            announce(`已选中分块 ${partNumber(chunkIndex)}，${bits}-bit ${quantization}`);
          }
        },
        telemetry: writeTelemetry,
        unavailable,
      });
      stage.current = controller ?? null;
      timeline.invalidate();
    }).catch(unavailable);

    return () => {
      active = false;
      compact.removeEventListener("change", collapseOnCompact);
      unsubscribe();
      controller?.dispose();
      stage.current = null;
    };
  }, [story, onStats, onChapterChange]);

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
    selectMode(modes[next]);
    event.currentTarget.querySelectorAll<HTMLButtonElement>("[role=radio]")[next]?.focus();
  }

  return (
    <>
      <div className="full-stage" data-status={status} data-chapter={chapter} aria-hidden="true">
        <div ref={backdrop} className="stage-backdrop">
          {status === "unavailable" ? <StaticSculpture /> : <StageReticle />}
        </div>
        <div ref={canvas} className="stage-canvas" />
      </div>

      {status === "unavailable" && <p className="sr-only" role="status">3D 舞台暂不可用，已切换为静态核心展示。</p>}
      <span className="sr-only" aria-live="polite" aria-atomic="true">
        <span key={sequence}>{announcement}</span>
      </span>

      <div ref={callout} className="callout-pin" aria-hidden="true" lang="en">
        <div className="callout-anchor">
          <span className="callout-dot" />
          <svg className="callout-line" width="1" height="1" fill="none">
            <path pathLength="1" />
          </svg>
        </div>
        <span className="callout-label" />
      </div>

      <div ref={progress} className="mobile-progress" aria-hidden="true" />
      <nav ref={rail} className="chapter-rail" aria-label="镜头章节">
        <ol>
          {chapters.map(({ id, label, title }, index) => (
            <li key={id}>
              <a href={"#" + id} aria-label={title} aria-current={chapter === index ? "location" : undefined}>
                <span className="chapter-number">{String(index + 1).padStart(2, "0")}</span>
                <span className="chapter-label" lang="en">{label}</span>
                <span className="chapter-tick" aria-hidden="true" />
              </a>
            </li>
          ))}
        </ol>
      </nav>

      {(effectiveMode === "3MF" || effectiveMode === "MQLT") && (
        <LabDock ref={labReadout} mode={effectiveMode} placement={labPlacement} hidden={labHidden}
          expanded={expanded} reduced={reduced} f3mf={f3mf} mqlt={mqlt} chunkTriangles={chunkTriangles}
          telemetry={latestTelemetry} onExpand={() => {
            setExpanded((current) => !current);
            story.current?.invalidate();
          }}
          onScanToggle={toggleScan} onDecode={replayDecode} onF3mfChange={changeF3mf}
          onMqltChange={changeMqlt} onQuantModeChange={changeQuantMode} />
      )}

      {status !== "unavailable" && (
        <div className="camera-dock" data-index={selected} data-hidden={status !== "ready" || chapter === closingChapterIndex || project !== null ? "" : undefined}>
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
                onClick={() => selectMode(value)}
              >{value}</button>
            ))}
          </div>
          <button className="camera-reset" type="button" aria-label="重置视角" title="重置视角"
            data-resetting={resetting ? "" : undefined} onClick={resetView}>
            <RotateCcw size={18} strokeWidth={1.5} absoluteStrokeWidth aria-hidden="true" />
          </button>
          <span ref={bearing} className="viewport-bearing hud" lang="en" aria-hidden="true" />
        </div>
      )}
    </>
  );
}
