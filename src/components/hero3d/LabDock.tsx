import { ArrowLeftRight, ChevronDown, ChevronUp, Link, RotateCw, StepForward, Unlink, X, Zap } from "lucide-react";
import { useId, useImperativeHandle, useLayoutEffect, useRef } from "react";
import type { KeyboardEvent, Ref, RefObject } from "react";
import { f3mfBench, mqltBenchRawMb, mqltPresets } from "./story";
import type { F3mfDemoState, MqltDemoState, QuantBits, QuantMode, StageTelemetry } from "./story";

export const compactLabQuery = "(width < 768px), (768px <= width < 1024px) and (orientation: portrait), (768px <= width < 1024px) and (orientation: landscape) and (height < 640px)";

const engineOptions = [
  { value: "sax", label: "SAX + Worker" },
  { value: "dom", label: "DOM 单线程" },
] as const;
const quantOptions = [
  { value: "shared", label: "共享量化" },
  { value: "per-chunk", label: "独立裂边" },
] as const;
const bitPresets: readonly QuantBits[] = [4, 6, 8, 10];
const bitOptions = bitPresets.map((value) => ({ value, label: value + "b" }));
const iconStyle = { strokeWidth: 1.5, absoluteStrokeWidth: true, "aria-hidden": true } as const;
const triangleFormatter = new Intl.NumberFormat("en-US");
export const formatTriangles = (count: number | undefined) => count === undefined ? "—" : triangleFormatter.format(count);
export const partNumber = (index: number) => String(index + 1).padStart(2, "0");
export const partWorker = (index: number) => index % 4 + 1;

type LabPlacement = "hero-top-right" | "stage-left" | "stage-right";
export type LabReadout = (telemetry: StageTelemetry) => void;

type LabDockProps = {
  ref: Ref<LabReadout>;
  mode: "3MF" | "MQLT";
  placement: LabPlacement;
  hidden: boolean;
  expanded: boolean;
  reduced: boolean;
  f3mf: F3mfDemoState;
  mqlt: MqltDemoState;
  chunkTriangles: readonly number[];
  telemetry: RefObject<StageTelemetry | null>;
  onExpand: () => void;
  onScanToggle: () => void;
  onDecode: () => void;
  onF3mfChange: (patch: Partial<F3mfDemoState>) => void;
  onMqltChange: (patch: Partial<MqltDemoState>) => void;
  onQuantModeChange: (mode: QuantMode) => void;
};

function RadioGroup<T extends string | number>({ label, options, value, onChange, signalValue }: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  signalValue?: T;
}) {
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const selected = options.findIndex((option) => option.value === value);
    const count = options.length;
    let next: number;
    switch (event.key) {
      case "ArrowRight": case "ArrowDown": next = (selected + 1) % count; break;
      case "ArrowLeft": case "ArrowUp": next = (selected + count - 1) % count; break;
      case "Home": next = 0; break;
      case "End": next = count - 1; break;
      default: return;
    }
    event.preventDefault();
    onChange(options[next].value);
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next]?.focus();
  }

  return (
    <div className="lab-segments" role="radiogroup" aria-label={label} onKeyDown={onKeyDown}>
      {options.map((option) => (
        <button key={option.value} value={option.value} type="button" role="radio" aria-checked={value === option.value}
          tabIndex={value === option.value ? 0 : -1} data-signal={signalValue === option.value ? "" : undefined}
          onClick={() => onChange(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

function writeText(node: HTMLElement | null, value: string) {
  if (node && node.textContent !== value) node.textContent = value;
}

function writeTone(node: HTMLElement | null, tone: string) {
  if (node && node.dataset.tone !== tone) node.dataset.tone = tone;
}

export function LabDock({
  ref, mode, placement, hidden, expanded, reduced, f3mf, mqlt, chunkTriangles, telemetry,
  onExpand, onScanToggle, onDecode, onF3mfChange, onMqltChange, onQuantModeChange,
}: LabDockProps) {
  const controlsId = useId();
  const dock = useRef<HTMLElement>(null);
  const replayButton = useRef<HTMLButtonElement>(null);
  const summary = useRef<HTMLSpanElement>(null);
  const time = useRef<HTMLSpanElement>(null);
  const memory = useRef<HTMLSpanElement>(null);
  const frameRate = useRef<HTMLSpanElement>(null);
  const memoryBar = useRef<HTMLSpanElement>(null);
  const workers = useRef<HTMLSpanElement>(null);
  const decodeTime = useRef<HTMLSpanElement>(null);

  const scan = mode === "3MF";
  const dom = f3mf.engine === "dom";
  const part = f3mf.selectedPart;
  const chunk = mqlt.selectedChunk;
  const split = mqlt.split > 0.05;
  const shared = mqlt.quantMode === "shared";
  const seam = !shared && mqlt.split <= 0.25;
  const compactStatus = shared ? "0缝隙" : seam ? "CRACK" : "PER-CHUNK";
  const preset = mqltPresets[mqlt.bits];
  const saving = `-${Math.round(preset.savedPct)}%`;
  const totalTris = chunkTriangles.reduce((sum, count) => sum + count, 0);
  const chunkKb = totalTris > 0 && chunkTriangles[chunk] !== undefined
    ? Math.round(chunkTriangles[chunk] / totalTris * preset.sizeMb * 1024) : "—";

  useLayoutEffect(() => {
    const panel = dock.current;
    if (!panel) return;
    // Reserve the actual height in the mobile reading area, including wrapped text and browser zoom.
    const root = document.documentElement.style;
    root.setProperty("--lab-height", panel.getBoundingClientRect().height + "px");
    const observer = new ResizeObserver(([entry]) => {
      root.setProperty("--lab-height", entry.borderBoxSize[0].blockSize + "px");
    });
    observer.observe(panel, { box: "border-box" });
    return () => {
      observer.disconnect();
      root.removeProperty("--lab-height");
    };
  }, [expanded, hidden, mode]);

  useImperativeHandle(ref, () => {
    function write(data: StageTelemetry) {
      if (scan) {
        const { f3mfEngine, f3mfMemoryMb: mb, f3mfElapsedSec, f3mfBlocked: blocked } = data;
        const seconds = f3mfElapsedSec.toFixed(2) + "s";
        const dom = f3mfEngine === "dom";
        const ratio = (mb / f3mfBench.sax.peakMb).toFixed(1);
        writeText(time.current, seconds);
        writeText(memory.current, dom ? `${mb}MB · ${ratio}×` : `${mb}MB`);
        writeTone(memory.current, dom ? "signal" : "normal");
        const fps = data.f3mfFps;
        writeText(frameRate.current, blocked ? `${fps} FPS · BLOCKED` : `${fps} FPS · 0ms`);
        writeTone(frameRate.current, blocked ? "signal" : "success");
        if (memoryBar.current) {
          const width = Number((mb / f3mfBench.maxMemoryMb * 100).toFixed(2)) + "%";
          if (memoryBar.current.style.width !== width) memoryBar.current.style.width = width;
          writeTone(memoryBar.current, mb > 160 ? "signal" : "success");
        }
        const tail = dom ? (blocked ? " · BLOCK" : "") : ` · ${fps}FPS`;
        writeText(summary.current, `${f3mfEngine.toUpperCase()} ${seconds} · ${mb}MB${tail}`);
      } else {
        const elapsed = data.mqltElapsedMs + "ms";
        writeText(decodeTime.current, elapsed);
        writeText(summary.current, `${saving} · ${elapsed} · ${compactStatus}`);
      }
      const active = scan ? data.f3mfWorkers : data.mqltWorkers;
      const tone = scan && data.f3mfEngine === "dom" ? "signal" : "success";
      const pool = workers.current;
      if (pool) {
        const busy = [];
        for (let i = 0; i < active.length; i++) {
          if (active[i]) busy.push("W" + (i + 1));
          writeTone(pool.children[i] as HTMLElement, active[i] ? tone : "idle");
        }
        const label = busy.length ? busy.join("、") + " 活跃" : "所有通道空闲";
        if (pool.ariaLabel !== label) pool.ariaLabel = label;
      }
    }
    if (telemetry.current) write(telemetry.current);
    return write;
  }, [scan, saving, compactStatus, telemetry]);

  const ScanIcon = reduced ? StepForward : RotateCw;
  const QuickIcon = scan ? ArrowLeftRight : shared ? Unlink : Link;
  const quickLabel = scan ? (dom ? "切换到 SAX + Worker" : "切换到 DOM 单线程") : (shared ? "切换到独立裂边" : "切换到共享量化");

  return (
    <section ref={dock} className="lab-dock" data-lenis-prevent data-mode={mode} data-placement={placement}
      data-expanded={expanded} data-hidden={hidden ? "" : undefined}
      aria-label={scan ? "3MF Stream Lab" : "MQLT Quant Lab"}>
      <div className="lab-compact">
        <span className="lab-mode hud" lang="en">{mode}</span>
        <span ref={summary} className="lab-summary hud" />
        <button className="lab-quick" type="button" aria-label={quickLabel} title={quickLabel}
          onClick={() => scan ? onF3mfChange({ engine: dom ? "sax" : "dom" }) : onQuantModeChange(shared ? "per-chunk" : "shared")}>
          <QuickIcon size={15} {...iconStyle} />
        </button>
        <button className="lab-expand" type="button" aria-expanded={expanded} aria-controls={controlsId} onClick={onExpand}>
          调参
          {expanded ? <ChevronDown size={13} {...iconStyle} /> : <ChevronUp size={13} {...iconStyle} />}
        </button>
      </div>

      <div id={controlsId} className="lab-controls">
        <div className="lab-toolbar">
          {scan ? (
            <>
              <RadioGroup label="3MF 解析引擎" options={engineOptions} value={f3mf.engine} signalValue="dom"
                onChange={(engine) => onF3mfChange({ engine })} />
              <button ref={replayButton} className="lab-action" type="button" aria-label={reduced ? "切换解析阶段" : "重跑 3MF 解析对比"}
                onClick={onScanToggle}><ScanIcon size={13} {...iconStyle} />{reduced ? "阶段" : "重跑"}</button>
              <button className="lab-toggle" type="button" aria-pressed={f3mf.shading === "vertex"}
                onClick={() => onF3mfChange({ shading: f3mf.shading === "vertex" ? "alloy" : "vertex" })}>顶点色</button>
            </>
          ) : (
            <>
              <button className="lab-action" type="button" aria-label="重放 4-Worker 并行解码" onClick={onDecode}>
                <Zap size={13} {...iconStyle} />并行解码
              </button>
              <RadioGroup label="量化方式" options={quantOptions} value={mqlt.quantMode} signalValue={seam ? "per-chunk" : undefined}
                onChange={onQuantModeChange} />
              <button className="lab-toggle" type="button" aria-pressed={split}
                onClick={() => onMqltChange({ split: split ? 0 : 0.42 })}>展开</button>
            </>
          )}
        </div>

        <div className="lab-meters hud">
          {scan ? (
            <div className="lab-readings">
              <span>TIME <b ref={time} /></span>
              <span>MEM <b ref={memory} /></span>
              <span ref={frameRate} />
            </div>
          ) : (
            <div className="lab-preset">
              <RadioGroup label="量化位数" options={bitOptions} value={mqlt.bits} onChange={(bits) => onMqltChange({ bits })} />
              <span>{mqltBenchRawMb}→{preset.sizeMb}MB <b data-tone="success">{saving}</b></span>
            </div>
          )}
          <div className="lab-meter-row">
            <span className="lab-track" aria-hidden="true">
              {scan ? <span key="memory" ref={memoryBar} /> :
                <span key="size" style={{ width: preset.sizeMb / mqltBenchRawMb * 100 + "%" }} />}
            </span>
            <span ref={workers} className="lab-workers" role="img">
              {[1, 2, 3, 4].map((lane) => <span key={lane}>W{lane}</span>)}
            </span>
            {!scan && <span ref={decodeTime} className="lab-decode-time" />}
          </div>
        </div>

        <div className="lab-inspect hud">
          {scan ? part === null ? (
            <>
              <span>BENCH {f3mfBench.trisLabel} TRIS · {f3mfBench.rawMb}MB</span>
              <span className="lab-pick-hint">点击雕塑检视分件</span>
            </>
          ) : (
            <>
              <span>part_{partNumber(part)}.model · W{partWorker(part)} · {formatTriangles(chunkTriangles[part])} TRIS</span>
              <button className="lab-clear" type="button" aria-label="取消选中分件" onClick={() => {
                replayButton.current?.focus({ preventScroll: true });
                onF3mfChange({ selectedPart: null });
              }}><X size={13} {...iconStyle} /></button>
            </>
          ) : (
            <>
              <span>CH {partNumber(chunk)} · {formatTriangles(chunkTriangles[chunk])} TRIS · {chunkKb} KB</span>
              <span className="lab-status" data-tone={shared ? "success" : seam ? "signal" : "idle"}>
                {shared ? "WATERTIGHT · 0 缝隙" : seam ? "SEAM CRACK" : "PER-CHUNK"}
              </span>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
