import { memo, useMemo } from "react";
import type { BoardItem } from "@/lib/canvas-types";

interface Props {
  items: BoardItem[];
  stagePos: { x: number; y: number };
  stageScale: number;
  stageSize: { width: number; height: number };
  onNavigate?: (x: number, y: number) => void;
}

// Lightweight minimap — no Konva, pure HTML for performance (bundle-barrel avoidance, transform-only)
export const CanvasMinimap = memo(function CanvasMinimap({ items, stagePos, stageScale, stageSize }: Props) {
  const bounds = useMemo(() => {
    if (items.length === 0) return { minX: -400, minY: -300, maxX: 400, maxY: 300 };
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const it of items) {
      minX = Math.min(minX, it.x);
      minY = Math.min(minY, it.y);
      maxX = Math.max(maxX, it.x + it.width);
      maxY = Math.max(maxY, it.y + it.height);
    }
    const pad = 120;
    return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
  }, [items]);

  const w = bounds.maxX - bounds.minX;
  const h = bounds.maxY - bounds.minY;

  // viewport rect in world coords
  const view = useMemo(() => {
    const vx = -stagePos.x / stageScale;
    const vy = -stagePos.y / stageScale;
    const vw = stageSize.width / stageScale;
    const vh = stageSize.height / stageScale;
    return { x: vx, y: vy, width: vw, height: vh };
  }, [stagePos.x, stagePos.y, stageScale, stageSize.width, stageSize.height]);

  return (
    <div className="absolute bottom-6 right-4 z-20 hidden h-28 w-40 overflow-hidden rounded-lg border border-border bg-card/90 shadow-md backdrop-blur-sm md:block" aria-hidden>
      <div className="relative h-full w-full bg-muted/30">
        {/* items */}
        {items.map((it) => {
          const left = ((it.x - bounds.minX) / w) * 100;
          const top = ((it.y - bounds.minY) / h) * 100;
          const wi = (it.width / w) * 100;
          const hi = (it.height / h) * 100;
          return (
            <div
              key={it.id}
              className="absolute rounded-[1px] bg-foreground/15"
              style={{ left: `${left}%`, top: `${top}%`, width: `${Math.max(wi, 1.5)}%`, height: `${Math.max(hi, 1.5)}%` }}
            />
          );
        })}
        {/* viewport */}
        <div
          className="absolute rounded-sm border border-primary/60 bg-primary/10"
          style={{
            left: `${((view.x - bounds.minX) / w) * 100}%`,
            top: `${((view.y - bounds.minY) / h) * 100}%`,
            width: `${(view.width / w) * 100}%`,
            height: `${(view.height / h) * 100}%`,
          }}
        />
      </div>
      <div className="absolute bottom-1 right-1 rounded bg-card/80 px-1 py-0.5 font-mono text-[9px] text-muted-foreground">
        {Math.round(stageScale * 100)}%
      </div>
    </div>
  );
});
