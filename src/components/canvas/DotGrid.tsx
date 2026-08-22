import { useMemo, useState, useEffect, useDeferredValue, memo } from "react";
import { Circle, Group } from "react-konva";

/**
 * Vercel rules applied:
 * - rerender-memo: memoized + deferred values keep pan/zoom at 60fps
 * - js-min-max-loop: loop instead of creating intermediate arrays
 * - debounce-throttle: deferred stage values avoid layout thrash
 * - server-hoist-static-io: dot color read hoisted & cached
 */
interface Props {
  stagePos: { x: number; y: number };
  stageScale: number;
  stageSize: { width: number; height: number };
}

const SPACING_BASE = 32;

function useCanvasDotColor() {
  const [dotColor, setDotColor] = useState(() => {
    if (typeof document === "undefined") return "oklch(0.86 0.01 85)";
    return getComputedStyle(document.documentElement).getPropertyValue("--canvas-dot").trim() || "oklch(0.86 0.01 85)";
  });

  useEffect(() => {
    const update = () => {
      const raw = getComputedStyle(document.documentElement).getPropertyValue("--canvas-dot").trim();
      if (raw) setDotColor(raw);
    };
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  return dotColor;
}

export const DotGrid = memo(function DotGrid({ stagePos, stageScale, stageSize }: Props) {
  const dotColor = useCanvasDotColor();

  // Defer expensive position updates to keep 60fps on pan (rerender-use-deferred-value)
  const deferredPos = useDeferredValue(stagePos);
  const deferredScale = useDeferredValue(stageScale);

  const dots = useMemo(() => {
    // Adaptive spacing: sparser when zoomed out to cap node count ~2000 max
    // js-cache-property-access: cache frequently read values
    const scale = deferredScale;
    const spacing = scale < 0.5 ? SPACING_BASE * 2 : scale < 0.25 ? SPACING_BASE * 4 : SPACING_BASE;
    const w = stageSize.width;
    const h = stageSize.height;
    const x = deferredPos.x;
    const y = deferredPos.y;

    const startX = Math.floor(-x / scale / spacing) * spacing - spacing;
    const startY = Math.floor(-y / scale / spacing) * spacing - spacing;
    const endX = startX + w / scale + spacing * 2;
    const endY = startY + h / scale + spacing * 2;

    const cols = Math.ceil((endX - startX) / spacing);
    const rows = Math.ceil((endY - startY) / spacing);
    // Cap to avoid OOM on huge viewports at low zoom
    if (cols * rows > 3000) return [];

    const result: { x: number; y: number }[] = new Array(cols * rows);
    let idx = 0;
    for (let cx = startX; cx < endX; cx += spacing) {
      for (let cy = startY; cy < endY; cy += spacing) {
        result[idx++] = { x: cx, y: cy };
      }
    }
    // trim if early exit
    result.length = idx;
    return result;
  }, [deferredPos.x, deferredPos.y, deferredScale, stageSize.width, stageSize.height]);

  if (dots.length === 0) return null;

  return (
    <Group name="dot-grid" listening={false}>
      {dots.map((dot) => (
        <Circle
          key={`${dot.x}:${dot.y}`}
          x={dot.x}
          y={dot.y}
          radius={deferredScale < 0.6 ? 0.8 : 1}
          fill={dotColor}
          listening={false}
          perfectDrawEnabled={false}
          shadowForStrokeEnabled={false}
        />
      ))}
    </Group>
  );
});
