import { useEffect, useRef, useState, useMemo } from "react";
import { Stage, Layer, Circle, Group } from "react-konva";

/**
 * Lightweight full-viewport dot grid for auth/landing backgrounds.
 * Reuses the same spacing logic as the canvas DotGrid but rendered
 * as a static background layer (no pan/zoom coupling).
 */
export function DotGridBg() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 800, height: 600 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect;
      setSize({ width, height });
    });
    ro.observe(el);
    setSize({ width: el.clientWidth, height: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const dots = useMemo(() => {
    const spacing = 32;
    const result: { x: number; y: number }[] = [];
    for (let x = 0; x < size.width; x += spacing) {
      for (let y = 0; y < size.height; y += spacing) {
        result.push({ x, y });
      }
    }
    return result;
  }, [size.width, size.height]);

  return (
    <div ref={containerRef} className="absolute inset-0 pointer-events-none" aria-hidden>
      <Stage width={size.width} height={size.height}>
        <Layer listening={false}>
          <Group>
            {dots.map((dot) => (
              <Circle key={`${dot.x}:${dot.y}`} x={dot.x} y={dot.y} radius={1.15} fill="var(--canvas-dot)" opacity={0.9} listening={false} />
            ))}
          </Group>
        </Layer>
      </Stage>
    </div>
  );
}
