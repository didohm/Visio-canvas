import { useRef, useEffect, useCallback, memo, useState } from "react";
import { Image as KonvaImage, Rect, Text as KonvaText, Transformer } from "react-konva";
import useImage from "@/hooks/use-konva-image";
import type { BoardItem } from "@/lib/canvas-types";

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

// rerender-memo: avoid re-rendering off-screen images on selection changes elsewhere
export const CanvasImage = memo(function CanvasImage({ item, isSelected, onSelect, onUpdate, onContextMenu }: Props) {
  const imageRef = useRef<any>(null);
  const trRef = useRef<any>(null);
  const [image, status] = useImage(item.image_url || "", "anonymous");
  const accent = useAccentColor();

  useEffect(() => {
    if (isSelected && trRef.current && imageRef.current) {
      trRef.current.nodes([imageRef.current]);
      trRef.current.getLayer()?.batchDraw();
    }
  }, [isSelected]);

  const handleDragEnd = useCallback(
    (e: any) => {
      onUpdate({
        x: e.target.x(),
        y: e.target.y(),
      });
    },
    [onUpdate]
  );

  const handleTransformEnd = useCallback(() => {
    const node = imageRef.current;
    if (!node) return;

    const scaleX = node.scaleX();
    const scaleY = node.scaleY();

    const newWidth = Math.max(20, node.width() * scaleX);
    const newHeight = Math.max(20, node.height() * scaleY);

    // Apply final size directly to the node so it doesn't flash
    // back to old props while the DB update is in flight
    node.scaleX(1);
    node.scaleY(1);
    node.width(newWidth);
    node.height(newHeight);

    onUpdate({
      x: node.x(),
      y: node.y(),
      width: newWidth,
      height: newHeight,
      rotation: node.rotation(),
    });
  }, [onUpdate]);

  // loading / failed placeholder — keeps layout stable and gives user feedback
  if (!image) {
    const isLoading = status === "loading";
    return (
      <>
        <Rect
          ref={imageRef}
          x={item.x}
          y={item.y}
          width={item.width}
          height={item.height}
          rotation={item.rotation}
          fill={isLoading ? "#E8EAF0" : "#FEE2E2"}
          stroke={isLoading ? "#CBD5E1" : "#FCA5A5"}
          strokeWidth={1}
          dash={isLoading ? [6, 6] : undefined}
          cornerRadius={12}
          draggable
          onClick={onSelect}
          onTap={onSelect}
          onDragEnd={handleDragEnd}
          onTransformEnd={handleTransformEnd}
          onContextMenu={onContextMenu}
          perfectDrawEnabled={false}
        />
        {!isLoading && (
          <KonvaText
            x={item.x}
            y={item.y + item.height / 2 - 8}
            width={item.width}
            align="center"
            text="Failed to load"
            fontSize={12}
            fontFamily='"Albert Sans", sans-serif'
            fill="#991B1B"
            listening={false}
          />
        )}
        {isSelected && (
          <Transformer
            ref={trRef}
            rotateEnabled
            boundBoxFunc={(oldBox, newBox) => {
              if (Math.abs(newBox.width) < 20 || Math.abs(newBox.height) < 20) return oldBox;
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
  }

  return (
    <>
      <KonvaImage
        ref={imageRef}
        image={image}
        x={item.x}
        y={item.y}
        width={item.width}
        height={item.height}
        rotation={item.rotation}
        draggable
        perfectDrawEnabled={false}
        shadowForStrokeEnabled={false}
        onClick={onSelect}
        onTap={onSelect}
        onDragEnd={handleDragEnd}
        onTransformEnd={handleTransformEnd}
        onContextMenu={onContextMenu}
        cornerRadius={12}
        shadowColor="rgba(0,0,0,0.12)"
        shadowBlur={isSelected ? 16 : 8}
        shadowOffsetY={isSelected ? 4 : 2}
        shadowOpacity={1}
      />
      {isSelected && (
        <Transformer
          ref={trRef}
          rotateEnabled
          boundBoxFunc={(oldBox, newBox) => {
            // js-early-exit: reject too-small boxes immediately
            if (Math.abs(newBox.width) < 20 || Math.abs(newBox.height) < 20) return oldBox;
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
