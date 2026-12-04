import { ArrowUpRight } from "lucide-react";

export function ExternalArrow({ size = 14 }: { size?: number }) {
  return (
    <ArrowUpRight
      aria-hidden="true"
      className="shrink-0"
      size={size}
      strokeWidth={1.5} absoluteStrokeWidth
    />
  );
}
