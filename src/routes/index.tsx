import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, useRef, useCallback, useEffect, memo, useDeferredValue } from "react";
import { useForceLightMode } from "@/hooks/use-theme";
import { Card, CardContent } from "@/components/ui/card";
import { Stage, Layer, Image as KonvaImage, Transformer } from "react-konva";
import useImage from "@/hooks/use-konva-image";
import { DotGrid } from "@/components/canvas/DotGrid";
import landing1 from "@/assets/landing-1.jpeg";
import landing2 from "@/assets/landing-2.jpeg";
import landing3 from "@/assets/landing-3.webp";
import landing4 from "@/assets/landing-4.jpeg";
import landing5 from "@/assets/landing-5.webp";
import landing7 from "@/assets/landing-7.webp";
import landing8 from "@/assets/landing-8.jpeg";
import landing9 from "@/assets/landing-9.jpeg";
import landing10 from "@/assets/landing-10.jpeg";
import landing12 from "@/assets/landing-12.webp";

export const Route = createFileRoute("/")({
  component: LandingPage,
  head: () => ({
    meta: [
      { title: "Visio — Visual Mood Boards" },
      { name: "description", content: "Collect, organize, and share visual inspiration on a spatial canvas." },
    ],
  }),
});

// Images scattered around the edges in a balanced ring, centre kept clear for the title
// Positions validated programmatically: zero bbox overlaps (rotation-aware) and clear of hero card
const DEMO_IMAGES = [
  { id: "8", url: landing8, x: -1010, y: -530, width: 370, height: 370, rotation: 2.5 },
  { id: "3", url: landing3, x: -440, y: -600, width: 321, height: 409, rotation: -1 },
  { id: "2", url: landing2, x: 70, y: -660, width: 317, height: 461, rotation: 1.5 },
  { id: "9", url: landing9, x: 500, y: -480, width: 314, height: 314, rotation: -1 },
  { id: "1", url: landing1, x: -650, y: -110, width: 260, height: 260, rotation: -2 },
  { id: "5", url: landing5, x: -730, y: 160, width: 360, height: 240, rotation: -1.5 },
  { id: "10", url: landing10, x: -700, y: 450, width: 400, height: 400, rotation: 1.2 },
  { id: "7", url: landing7, x: 340, y: 50, width: 360, height: 240, rotation: -2.5 },
  { id: "12", url: landing12, x: 570, y: 330, width: 480, height: 270, rotation: -1.2 },
  { id: "4", url: landing4, x: -190, y: 250, width: 333, height: 444, rotation: 2 },
];

function LandingPage() {
  useForceLightMode();
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<any>(null);
  const [stageSize, setStageSize] = useState({ width: 800, height: 600 });
  const [stagePos, setStagePos] = useState({ x: 0, y: 0 });
  const [stageScale, setStageScale] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>("1");
  const positionsRef = useRef<Record<string, { x: number; y: number; width: number; height: number }>>({});

  const handleItemUpdate = useCallback((id: string, x: number, y: number, width: number, height: number) => {
    positionsRef.current[id] = { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) };
  }, []);

  const copyPositions = useCallback(() => {
    const result = DEMO_IMAGES.map((img) => {
      const override = positionsRef.current[img.id];
      return override
        ? { id: img.id, x: override.x, y: override.y, width: override.width, height: override.height }
        : { id: img.id, x: img.x, y: img.y, width: img.width, height: img.height };
    });
    navigator.clipboard.writeText(JSON.stringify(result, null, 2));
  }, []);

  // rerender-use-deferred-value: keep drag at 60fps
  const deferredPos = useDeferredValue(stagePos);
  const deferredScale = useDeferredValue(stageScale);


  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const ro = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect;
      setStageSize({ width, height });
      setStagePos({ x: width / 2, y: height / 2 });
    });
    ro.observe(container);
    setStagePos({ x: container.clientWidth / 2, y: container.clientHeight / 2 });
    setStageSize({ width: container.clientWidth, height: container.clientHeight });
    return () => ro.disconnect();
  }, []);

  const handleWheel = useCallback((e: any) => {
    e.evt.preventDefault();
    const scaleBy = 1.08;
    const stage = stageRef.current;
    const oldScale = stage.scaleX();
    const pointer = stage.getPointerPosition();
    const mousePointTo = {
      x: (pointer.x - stage.x()) / oldScale,
      y: (pointer.y - stage.y()) / oldScale,
    };
    const direction = e.evt.deltaY > 0 ? -1 : 1;
    const newScale = Math.min(Math.max(oldScale * Math.pow(scaleBy, direction), 0.8), 2);
    setStageScale(newScale);
    setStagePos({
      x: pointer.x - mousePointTo.x * newScale,
      y: pointer.y - mousePointTo.y * newScale,
    });
  }, []);

  const handleStageClick = (e: any) => {
    if (e.target === e.target.getStage() || e.target.attrs.name === "dot-grid") {
      setSelectedId(null);
    }
  };

  return (
    <div ref={containerRef} className="relative h-screen w-screen overflow-hidden bg-background">
      {/* Dev: copy positions */}
      <button
        onClick={copyPositions}
        className="absolute bottom-4 right-4 z-30 rounded bg-black/80 px-3 py-1.5 text-xs text-white hover:bg-black"
      >
        Copy positions
      </button>

      {/* Central card overlay — rendering-hoist-jsx: static content outside stage */}
      <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center px-4">
        <Card className="pointer-events-auto max-w-md border-border/50 bg-card/90 backdrop-blur-md shadow-xl">
          <CardContent className="flex flex-col items-center gap-4 px-10 py-10 sm:px-12">
            <h1 className="select-none text-[clamp(2.75rem,8vw,5.5rem)] font-semibold leading-none tracking-tighter text-foreground/90">
              Visio
            </h1>
            <p className="select-none text-center text-[15px] font-medium leading-relaxed tracking-tight text-muted-foreground sm:text-lg">
              Your visual thinking space — collect, arrange, and share inspiration on an infinite canvas.
            </p>
            <div className="mt-2 flex gap-3">
              <Link
                to="/signup"
                className="rounded-md bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                preload="viewport"
              >
                Get Started
              </Link>
              <Link
                to="/login"
                search={{ redirect: "/dashboard" }}
                className="rounded-md border border-border bg-card px-6 py-2.5 text-sm font-semibold text-foreground shadow-sm hover:bg-muted"
              >
                Sign in
              </Link>
            </div>
            <p className="text-center text-xs text-muted-foreground/70">No credit card • Free to start</p>
          </CardContent>
        </Card>
      </div>

      {/* Interactive Konva canvas — deferred values keep 60fps */}
      <Stage
        ref={stageRef}
        width={stageSize.width}
        height={stageSize.height}
        scaleX={deferredScale}
        scaleY={deferredScale}
        x={deferredPos.x}
        y={deferredPos.y}
        draggable
        onWheel={handleWheel}
        onClick={handleStageClick}
        onTap={handleStageClick}
        onDragEnd={(e) => {
          if (e.target === stageRef.current) {
            setStagePos({ x: e.target.x(), y: e.target.y() });
          }
        }}
      >
        <Layer listening={false}>
          <DotGrid stagePos={deferredPos} stageScale={deferredScale} stageSize={stageSize} />
        </Layer>
        <Layer>
          {DEMO_IMAGES.map((img) => (
            <DemoImage
              key={img.id}
              item={img}
              isSelected={selectedId === img.id}
              onSelect={() => setSelectedId(img.id)}
              onUpdate={handleItemUpdate}
            />
          ))}
        </Layer>
      </Stage>
    </div>
  );
}

// rerender-memo + js-cache-function-results for landing demo
const DemoImage = memo(function DemoImage({ item, isSelected, onSelect, onUpdate }: {
  item: typeof DEMO_IMAGES[number];
  isSelected: boolean;
  onSelect: () => void;
  onUpdate?: (id: string, x: number, y: number, width: number, height: number) => void;
}) {
  const [image] = useImage(item.url, "anonymous");
  // rerender-lazy-state-init for position
  const [pos, setPos] = useState(() => ({ x: item.x, y: item.y }));
  const [size, setSize] = useState(() => ({ width: item.width, height: item.height }));
  const shapeRef = useRef<any>(null);
  const trRef = useRef<any>(null);

  useEffect(() => {
    if (isSelected && trRef.current && shapeRef.current) {
      trRef.current.nodes([shapeRef.current]);
      trRef.current.getLayer()?.batchDraw();
    }
  }, [isSelected, image]);

  // rendering-content-visibility: don't render until image loaded
  if (!image) return null;

  return (
    <>
      <KonvaImage
        ref={shapeRef}
        image={image}
        x={pos.x}
        y={pos.y}
        width={size.width}
        height={size.height}
        rotation={item.rotation ?? 0}
        draggable
        perfectDrawEnabled={false}
        cornerRadius={12}
        shadowColor="rgba(0,0,0,0.12)"
        shadowBlur={12}
        shadowOffsetY={4}
        shadowForStrokeEnabled={false}
        onClick={onSelect}
        onTap={onSelect}
        onDragEnd={(e) => {
          const newPos = { x: e.target.x(), y: e.target.y() };
          setPos(newPos);
          onUpdate?.(item.id, newPos.x, newPos.y, size.width, size.height);
        }}
        onTransformEnd={() => {
          const node = shapeRef.current;
          if (!node) return;
          const scaleX = node.scaleX();
          const scaleY = node.scaleY();
          node.scaleX(1);
          node.scaleY(1);
          const newPos = { x: node.x(), y: node.y() };
          const newSize = {
            width: Math.max(50, node.width() * scaleX),
            height: Math.max(50, node.height() * scaleY),
          };
          setPos(newPos);
          setSize(newSize);
          onUpdate?.(item.id, newPos.x, newPos.y, newSize.width, newSize.height);
        }}
      />
      {isSelected && (
        <Transformer
          ref={trRef}
          rotateEnabled={false}
          boundBoxFunc={(oldBox, newBox) => {
            if (newBox.width < 50 || newBox.height < 50) return oldBox;
            return newBox;
          }}
          borderStroke="oklch(0.55 0.22 264)"
          anchorStroke="oklch(0.55 0.22 264)"
          anchorFill="#fff"
          anchorSize={8}
          anchorCornerRadius={2}
        />
      )}
    </>
  );
});
