import { useRef, useEffect, useCallback, memo, useMemo, useState } from "react";
import { Rect, Circle, Line, Arrow, Transformer } from "react-konva";
import type { BoardItem, ShapeKind } from "@/lib/canvas-types";

function useAccentColor() {
  const [c, setC] = useState(() => {
    if (typeof document === "undefined") return "oklch(0.55 0.22 264)";
    return getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "oklch(0.55 0.22 264)";
  });
  useEffect(() => {
    const update = () => {
      const v = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim();
      if (v) setC(v);
    };
    update();
    const obs = new MutationObserver(update);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => obs.disconnect();
  }, []);
  return c;
}

interface Props {
  item: BoardItem;
  isSelected: boolean;
  onSelect: () => void;
  onUpdate: (updates: Partial<BoardItem>) => void;
  onContextMenu?: (e: any) => void;
}

function getShapeMeta(item: BoardItem) {
  const m = (item.metadata ?? {}) as Record<string, any>;
  return {
    fill: m.fill ?? "#E5E7EB",
    stroke: m.stroke ?? "#111827",
    strokeWidth: m.strokeWidth ?? 2,
    opacity: m.opacity ?? 1,
    cornerRadius: m.cornerRadius ?? 12,
    points: m.points as number[] | undefined,
  };
}

export const CanvasShape = memo(function CanvasShape({ item, isSelected, onSelect, onUpdate, onContextMenu }: Props) {
  const shapeRef = useRef<any>(null);
  const trRef = useRef<any>(null);
  const accent = useAccentColor();

  const kind = item.type as ShapeKind;
  const meta = getShapeMeta(item);

  useEffect(() => {
    if (isSelected && trRef.current && shapeRef.current) {
      trRef.current.nodes([shapeRef.current]);
      trRef.current.getLayer()?.batchDraw();
    }
  }, [isSelected]);

  const handleDragEnd = useCallback((e: any) => {
    onUpdate({ x: e.target.x(), y: e.target.y() });
  }, [onUpdate]);

  const handleTransformEnd = useCallback(() => {
    const node = shapeRef.current;
    if (!node) return;

    // For line/arrow we handle differently
    if (kind === "line" || kind === "arrow") {
      // Lines scale via points rather than width — bake scale into points
      const scaleX = node.scaleX();
      const scaleY = node.scaleY();
      const points: number[] = node.points() as number[];
      const newPoints = points.map((v, i) => (i % 2 === 0 ? v * scaleX : v * scaleY));
      node.scaleX(1);
      node.scaleY(1);
      node.points(newPoints);
      onUpdate({
        x: node.x(),
        y: node.y(),
        rotation: node.rotation(),
        metadata: { ...(item.metadata as any), points: newPoints },
      });
      return;
    }

    const scaleX = node.scaleX();
    const scaleY = node.scaleY();
    const newWidth = Math.max(20, node.width() * scaleX);
    const newHeight = Math.max(20, node.height() * scaleY);
    node.scaleX(1);
    node.scaleY(1);
    // For circle, keep square
    if (kind === "circle") {
      const d = Math.max(newWidth, newHeight);
      node.width(d);
      node.height(d);
      onUpdate({ x: node.x(), y: node.y(), width: d, height: d, rotation: node.rotation() });
    } else {
      node.width(newWidth);
      node.height(newHeight);
      onUpdate({ x: node.x(), y: node.y(), width: newWidth, height: newHeight, rotation: node.rotation() });
    }
  }, [onUpdate, item.metadata, kind]);

  const commonProps = {
    ref: shapeRef,
    x: item.x,
    y: item.y,
    rotation: item.rotation,
    draggable: true,
    fill: meta.fill,
    stroke: meta.stroke,
    strokeWidth: meta.strokeWidth,
    opacity: meta.opacity,
    perfectDrawEnabled: false,
    shadowForStrokeEnabled: false,
    shadowColor: "rgba(0,0,0,0.1)",
    shadowBlur: isSelected ? 12 : 0,
    shadowOpacity: 1,
    onClick: onSelect,
    onTap: onSelect,
    onDragEnd: handleDragEnd,
    onTransformEnd: handleTransformEnd,
    onContextMenu,
  } as any;

  const shapeNode = useMemo(() => {
    if (kind === "rect") {
      return <Rect {...commonProps} width={item.width} height={item.height} cornerRadius={meta.cornerRadius} />;
    }
    if (kind === "circle") {
      const r = Math.min(item.width, item.height) / 2;
      // Circle uses offset: center at x+r, y+r
      return <Circle {...commonProps} radius={r} offsetX={-r} offsetY={-r} width={item.width} height={item.height} />;
    }
    if (kind === "line") {
      const pts = meta.points ?? [0, 0, item.width || 160, 0];
      return <Line {...commonProps} points={pts} lineCap="round" lineJoin="round" tension={0} />;
    }
    if (kind === "arrow") {
      const pts = meta.points ?? [0, 0, item.width || 160, 0];
      return <Arrow {...commonProps} points={pts} pointerLength={10} pointerWidth={10} fill={meta.stroke} />;
    }
    // fallback rect
    return <Rect {...commonProps} width={item.width} height={item.height} cornerRadius={8} />;
  }, [kind, item.width, item.height, item.x, item.y, item.rotation, meta.fill, meta.stroke, meta.strokeWidth, meta.opacity, meta.cornerRadius, meta.points, isSelected]);

  return (
    <>
      {shapeNode}
      {isSelected && (
        <Transformer
          ref={trRef}
          rotateEnabled
          keepRatio={kind === "circle"}
          enabledAnchors={
            kind === "line" || kind === "arrow"
              ? ["middle-left", "middle-right"]
              : ["top-left", "top-right", "bottom-left", "bottom-right", "middle-left", "middle-right", "top-center", "bottom-center"]
          }
          boundBoxFunc={(oldBox, newBox) => {
            if (newBox.width < 20 || newBox.height < 20) return oldBox;
            return newBox;
          }}
          borderStroke={accent}
          borderStrokeWidth={1.5}
          anchorStroke={accent}
          anchorFill="#fff"
          anchorSize={8}
          anchorCornerRadius={2}
        />
      )}
    </>
  );
});
