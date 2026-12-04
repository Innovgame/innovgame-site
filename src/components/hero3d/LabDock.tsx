import { ChevronDown, ChevronUp, Link, Pause, Play, StepForward, Unlink, X } from "lucide-react";
import { useId, useImperativeHandle, useRef } from "react";
import type { CSSProperties, KeyboardEvent, Ref, RefObject } from "react";
import type { F3mfDemoState, MqltDemoState, QuantBits, QuantMode, StageTelemetry } from "./story";

export const compactLabQuery = "(width < 768px), (768px <= width < 1024px) and (orientation: portrait), (768px <= width < 1024px) and (orientation: landscape) and (height < 640px)";

const shadingOptions = [
  { value: "alloy", label: "合金" },
  { value: "vertex", label: "顶点色" },
] as const;
const quantOptions = [
  { value: "shared", label: "共享量化" },
  { value: "per-chunk", label: "独立裂边" },
] as const;
const bitPresets: readonly QuantBits[] = [4, 5, 6, 8, 10];
const bitOptions = bitPresets.map((value) => ({ value, label: value + "b" }));
const iconStyle = { strokeWidth: 1.5, absoluteStrokeWidth: true, "aria-hidden": true } as const;
const triangleFormatter = new Intl.NumberFormat("en-US");
export const formatTriangles = (count: number | undefined) => count === undefined ? "—" : triangleFormatter.format(count);
export const partNumber = (index: number) => String(index + 1).padStart(2, "0");
export const partWorker = (index: number) => index % 4 + 1;

type LabPlacement = "hero-top-right" | "stage-left" | "stage-right";
export type ScanReadout = (telemetry: StageTelemetry) => void;

type LabDockProps = {
  ref: Ref<ScanReadout>;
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
  onScanSeek: (progress: number) => void;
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
        <button key={option.value} type="button" role="radio" aria-checked={value === option.value}
          tabIndex={value === option.value ? 0 : -1} data-signal={signalValue === option.value ? "" : undefined}
          onClick={() => onChange(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function LabDock({
  ref, mode, placement, hidden, expanded, reduced, f3mf, mqlt, chunkTriangles, telemetry,
  onExpand, onScanToggle, onScanSeek, onF3mfChange, onMqltChange, onQuantModeChange,
}: LabDockProps) {
  const controlsId = useId();
  const scanSlider = useRef<HTMLInputElement>(null);
  const scanPercent = useRef<HTMLSpanElement>(null);
  const scanParts = useRef<HTMLSpanElement>(null);
  const compactParts = useRef<HTMLSpanElement>(null);
  const streaming = f3mf.selectedPart === null;

  useImperativeHandle(ref, () => {
    function writeScan({ f3mfPercent, f3mfParsedParts }: StageTelemetry) {
      const slider = scanSlider.current;
      if (!slider) return;
      const value = String(f3mfPercent);
      const percent = value + "%";
      if (slider.value !== value) slider.value = value;
      if (slider.getAttribute("aria-valuetext") !== percent) {
        slider.setAttribute("aria-valuetext", percent);
        slider.style.setProperty("--pct", percent);
      }
      if (scanPercent.current && scanPercent.current.textContent !== percent) scanPercent.current.textContent = percent;
      const parts = `PARTS ${f3mfParsedParts}/8 · ${percent}`;
      if (compactParts.current && compactParts.current.textContent !== parts) compactParts.current.textContent = parts;
      if (scanParts.current && streaming) {
        const readout = parts + " · 4 WORKERS";
        if (scanParts.current.textContent !== readout) scanParts.current.textContent = readout;
      }
    }
    if (telemetry.current) writeScan(telemetry.current);
    return writeScan;
  });

  const scanAction = reduced ? "步进解析层" : f3mf.playing ? "暂停扫描" : "播放扫描";
  const ScanIcon = reduced ? StepForward : f3mf.playing ? Pause : Play;
  const scanButton = (
    <button className="lab-icon-button lab-scan-action" type="button" aria-label={scanAction}
      title={reduced ? "步进解析层（每步 12.5%）" : scanAction} onClick={onScanToggle}>
      <ScanIcon size={15} {...iconStyle} />
    </button>
  );
  const shared = mqlt.quantMode === "shared";
  const seam = !shared && mqlt.split <= 0.25;
  const quantStatus = shared ? "WATERTIGHT" : seam ? "SEAM CRACK" : "PER-CHUNK";
  const quantTone = shared ? "success" : seam ? "signal" : undefined;
  const QuantIcon = shared ? Unlink : Link;
  const nextQuantMode = shared ? "per-chunk" : "shared";
  const quantAction = shared ? "切换到独立裂边" : "切换到共享量化";
  const splitPercent = Math.round(mqlt.split * 100) + "%";
  const part = f3mf.selectedPart;
  const chunk = mqlt.selectedChunk;

  return (
    <section className="lab-dock" data-lenis-prevent data-mode={mode} data-placement={placement}
      data-expanded={expanded} data-hidden={hidden ? "" : undefined}
      aria-label={mode === "3MF" ? "3MF Stream Lab" : "MQLT Quant Lab"}>
      <div className="lab-compact">
        <span className="lab-mode hud" lang="en">{mode}</span>
        {mode === "3MF" ? (
          <span key="stream" ref={compactParts} className="lab-summary hud" lang="en" />
        ) : (
          <span key="quant" className="lab-summary hud" lang="en">{mqlt.bits}b · <span className="lab-status" data-tone={quantTone}>{quantStatus}</span></span>
        )}
        <div className="lab-quick-action">
          {mode === "3MF" ? scanButton : (
            <button className="lab-icon-button" type="button" aria-label={quantAction} title={quantAction}
              onClick={() => onQuantModeChange(nextQuantMode)}>
              <QuantIcon size={15} {...iconStyle} />
            </button>
          )}
        </div>
        <button className="lab-expand" type="button" aria-expanded={expanded} aria-controls={controlsId} onClick={onExpand}>
          调参
          {expanded ? <ChevronDown size={13} {...iconStyle} /> : <ChevronUp size={13} {...iconStyle} />}
        </button>
      </div>

      <div id={controlsId} className="lab-controls">
        {mode === "3MF" ? (
          <>
            <div className="lab-row">
              {scanButton}
              <label className="lab-range">
                <span className="hud" lang="en">SCAN</span>
                <input ref={scanSlider} className="lab-slider" type="range" min={0} max={100} step={1}
                  aria-label="流式进度" defaultValue={Math.round(f3mf.progress * 100)}
                  onChange={(event) => onScanSeek(event.currentTarget.valueAsNumber / 100)} />
                <span ref={scanPercent} className="lab-percent hud" aria-hidden="true" />
              </label>
              <div className="lab-scan-options">
                <RadioGroup label="3MF 着色模式" options={shadingOptions} value={f3mf.shading}
                  onChange={(shading) => onF3mfChange({ shading })} />
                <button className="lab-toggle" type="button" aria-pressed={f3mf.explode}
                  onClick={() => onF3mfChange({ explode: !f3mf.explode })}>拆解</button>
              </div>
            </div>
            <div className="lab-telemetry">
              {part === null ? (
                <>
                  <span key="stream" ref={scanParts} className="lab-truncate hud" lang="en" />
                  <span className="lab-pick-hint">点击雕塑检查分件</span>
                </>
              ) : (
                <>
                  <span key="part" className="lab-truncate hud lab-part-path" lang="en">
                    3D/Objects/part_{partNumber(part)}.model · W{partWorker(part)} · {formatTriangles(chunkTriangles[part])} TRIS
                  </span>
                  <button className="lab-clear" type="button" aria-label="取消选中分件" title="取消选中分件"
                    onClick={() => {
                      scanSlider.current?.focus({ preventScroll: true });
                      onF3mfChange({ selectedPart: null });
                    }}>
                    <X size={13} {...iconStyle} />
                  </button>
                </>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="lab-row">
              <label className="lab-range">
                <span className="hud" lang="en">SPLIT</span>
                <input className="lab-slider" type="range" min={0} max={100} step={1}
                  aria-label="分块展开" aria-valuetext={splitPercent} value={Math.round(mqlt.split * 100)}
                  style={{ "--pct": splitPercent } as CSSProperties}
                  onChange={(event) => onMqltChange({ split: event.currentTarget.valueAsNumber / 100 })} />
                <span className="lab-percent hud" aria-hidden="true">{splitPercent}</span>
              </label>
              <RadioGroup label="量化方式" options={quantOptions} value={mqlt.quantMode} signalValue={seam ? "per-chunk" : undefined}
                onChange={onQuantModeChange} />
            </div>
            <div className="lab-row lab-quant-row">
              <span className="hud" lang="en">QUANT</span>
              <RadioGroup label="量化位数" options={bitOptions} value={mqlt.bits} onChange={(bits) => onMqltChange({ bits })} />
            </div>
            <div className="lab-telemetry hud" lang="en">
              <span className="lab-truncate">CHUNK {partNumber(chunk)} · {formatTriangles(chunkTriangles[chunk])} TRIS · {mqlt.bits}-BIT</span>
              <span className="lab-status" data-tone={quantTone}>{quantStatus}</span>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
