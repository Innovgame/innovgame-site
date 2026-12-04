import { useId } from "react";
import type { PipelineStage, Project } from "../../data/site";

type Box = { x: number; y: number; width: number; height: number };
type Node = Box & { label: string; caption?: string; tone?: "worker" | "signal" | "optional" };
type Arrow = { path: string; tone?: "optional" };
type Layout = {
  nodes: Node[];
  arrows: Arrow[];
  lane?: Box;
  viewBox?: string;
};

const diagrams = new Map<string, { label: string; landscape: Layout; portrait: Layout }>(Object.entries({
  f3mf: {
    label: "3MF 压缩包在 Web Worker 中以 SAX 流式解析，结果交给 Three.js 构建模型。",
    landscape: {
      nodes: [
        { x: 16, y: 74, width: 102, height: 72, label: "3MF", caption: "压缩包" },
        { x: 151, y: 74, width: 102, height: 72, label: "SAX", caption: "流式解析" },
        { x: 286, y: 74, width: 128, height: 72, label: "Web Worker", caption: "并行解析", tone: "worker" },
        { x: 447, y: 74, width: 97, height: 72, label: "Three.js", caption: "构建器" },
      ],
      arrows: [{ path: "M118 110H151" }, { path: "M253 110H286" }, { path: "M414 110H447" }],
      lane: { x: 276, y: 46, width: 148, height: 116 },
    },
    portrait: {
      nodes: [
        { x: 63, y: 18, width: 154, height: 72, label: "3MF", caption: "压缩包" },
        { x: 63, y: 122, width: 154, height: 72, label: "SAX", caption: "流式解析" },
        { x: 63, y: 226, width: 154, height: 72, label: "Web Worker", caption: "并行解析", tone: "worker" },
        { x: 63, y: 330, width: 154, height: 72, label: "Three.js", caption: "构建器" },
      ],
      arrows: [{ path: "M140 90V122" }, { path: "M140 194V226" }, { path: "M140 298V330" }],
      lane: { x: 47, y: 198, width: 186, height: 111 },
    },
  },
  mqlt: {
    label: "三角网格切成独立分块，在共享量化体积上取整；可选经 Draco Worker 池编码，最后写入 MQLT 容器。",
    landscape: {
      nodes: [
        { x: 16, y: 50, width: 96, height: 66, label: "三角网格", caption: "输入" },
        { x: 139, y: 50, width: 96, height: 66, label: "独立分块", caption: "网格切分" },
        { x: 262, y: 50, width: 118, height: 66, label: "共享量化", caption: "共享网格", tone: "signal" },
        { x: 448, y: 50, width: 96, height: 66, label: "MQLT", caption: "容器" },
        { x: 348, y: 134, width: 124, height: 62, label: "Draco Worker", caption: "可选", tone: "optional" },
      ],
      arrows: [
        { path: "M112 83H139" },
        { path: "M235 83H262" },
        { path: "M380 83H448" },
        { path: "M321 116V157Q321 165 329 165H348", tone: "optional" },
        { path: "M472 165H488Q496 165 496 157V116", tone: "optional" },
      ],
    },
    portrait: {
      nodes: [
        { x: 16, y: 16, width: 140, height: 62, label: "三角网格", caption: "输入" },
        { x: 16, y: 104, width: 140, height: 62, label: "独立分块", caption: "网格切分" },
        { x: 16, y: 192, width: 140, height: 62, label: "共享量化", caption: "共享网格", tone: "signal" },
        { x: 16, y: 342, width: 140, height: 62, label: "MQLT", caption: "容器" },
        { x: 166, y: 260, width: 100, height: 62, label: "Draco Worker", caption: "可选", tone: "optional" },
      ],
      arrows: [
        { path: "M86 78V104" },
        { path: "M86 166V192" },
        { path: "M86 254V342" },
        { path: "M156 223H208Q216 223 216 231V260", tone: "optional" },
        { path: "M216 322V365Q216 373 208 373H156", tone: "optional" },
      ],
    },
  },
} satisfies Record<string, { label: string; landscape: Layout; portrait: Layout }>));

function stageLayout(stages: readonly PipelineStage[], portrait: boolean): Layout {
  const padding = 16;
  const gap = 28;
  const height = 62;
  const nodes = stages.map(({ label, shortLabel, tone }, index) => {
    const width = portrait ? 248 : Math.max(96, (shortLabel ?? label).length * 14 + 24);
    return { label: shortLabel ?? label, tone, width, height, x: padding, y: padding + (portrait ? index * (height + gap) : 0) };
  });
  const arrows = nodes.slice(1).map((node, index) => {
    const previous = nodes[index];
    if (portrait) return { path: "M140 " + (previous.y + height) + "V" + node.y };
    const edge = previous.x + previous.width;
    node.x = edge + gap;
    return { path: "M" + edge + " " + (padding + height / 2) + "H" + node.x };
  });
  const last = nodes[nodes.length - 1];
  const width = last.x + last.width + padding;
  return { nodes, arrows, viewBox: "0 0 " + width + " " + (last.y + height + padding) };
}

function Flow({ layout, label, portrait = false }: {
  layout: Layout;
  label: string;
  portrait?: boolean;
}) {
  const arrowId = useId();
  const hatchId = useId();

  return (
    <svg
      className={portrait ? "diagram diagram--portrait" : "diagram diagram--landscape"}
      viewBox={layout.viewBox ?? (portrait ? "0 0 280 420" : "0 0 560 220")}
      role="img"
      aria-label={label}
    >
      <defs>
        <marker id={arrowId} viewBox="0 0 8 8" refX="6.5" refY="4" markerWidth="8" markerHeight="8" orient="auto" markerUnits="userSpaceOnUse">
          <path className="diagram-arrowhead" d="M1.5 1.5 L6.5 4 L1.5 6.5 Z" />
        </marker>
        <pattern id={hatchId} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <path className="diagram-hatch" d="M0 0V7" />
        </pattern>
      </defs>

      {layout.lane && (
        <>
          <rect className="diagram-lane" {...layout.lane} rx="12" />
          <text className="diagram-lane-label" x={layout.lane.x + 10} y={layout.lane.y + 15}>WORKER THREAD</text>
        </>
      )}
      {layout.arrows.map(({ path, tone }) => (
        <path key={path} className="diagram-line" data-tone={tone} d={path} markerEnd={"url(#" + arrowId + ")"} />
      ))}

      {layout.nodes.map(({ x, y, width, height, label, caption, tone }) => (
        <g key={x + ":" + y} className="diagram-node" data-tone={tone}>
          <rect className="diagram-node-box" x={x} y={y} width={width} height={height} rx="6" />
          {tone === "optional" && (
            <rect x={x} y={y} width={width} height={height} rx="6" fill={"url(#" + hatchId + ")"} />
          )}
          <text x={x + width / 2} y={y + height / 2 - (caption ? 8 : 0)} className="diagram-node-label"
            textLength={layout.viewBox && label.length * 14 > width - 18 ? width - 18 : undefined} lengthAdjust="spacingAndGlyphs">{label}</text>
          {caption && <text x={x + width / 2} y={y + height / 2 + 13} className="diagram-node-caption">{caption}</text>}
        </g>
      ))}
    </svg>
  );
}

export function ProjectDiagram({ project }: { project: Project }) {
  const custom = diagrams.get(project.id);
  const stages = project.stages.length ? project.stages : [{ label: "暂无数据流" }];
  const label = custom?.label ?? stages.map((stage) => stage.label).join(" → ");
  const landscape = custom?.landscape ?? stageLayout(stages, false);
  const portrait = custom?.portrait ?? stageLayout(stages, true);

  return (
    <div className="diagram-surface">
      <Flow label={label} layout={landscape} />
      <Flow label={label} layout={portrait} portrait />
    </div>
  );
}
