import { memo, useState } from "react";
import { Square, Circle, Minus, ArrowRight, Shapes } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import type { ShapeKind } from "@/lib/canvas-types";

interface Props {
  onInsert: (kind: ShapeKind) => void;
}

const SHAPES: { kind: ShapeKind; label: string; desc: string; icon: React.ReactNode }[] = [
  { kind: "rect", label: "Rectangle", desc: "Rounded 12px • resizable", icon: <Square className="h-5 w-5" /> },
  { kind: "circle", label: "Circle", desc: "Perfect ratio • scale any size", icon: <Circle className="h-5 w-5" /> },
  { kind: "line", label: "Line", desc: "Stroke only • adjustable weight", icon: <Minus className="h-5 w-5" /> },
  { kind: "arrow", label: "Arrow", desc: "Directed line • pointer tip", icon: <ArrowRight className="h-5 w-5" /> },
];

function ShapeCard({ s, onInsert }: { s: (typeof SHAPES)[number]; onInsert: (k: ShapeKind) => void }) {
  return (
    <button
      onClick={() => onInsert(s.kind)}
      className="group flex flex-col items-center gap-3 rounded-2xl border border-border bg-card p-5 text-center shadow-sm transition-all hover:border-primary/30 hover:bg-muted/50 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-muted text-foreground transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
        {s.icon}
      </span>
      <span className="space-y-1">
        <span className="block text-sm font-semibold text-foreground">{s.label}</span>
        <span className="block text-xs leading-relaxed text-muted-foreground">{s.desc}</span>
      </span>
    </button>
  );
}

const ShapesDialog = memo(function ShapesDialog({ open, onOpenChange, onInsert }: { open: boolean; onOpenChange: (o: boolean) => void; onInsert: (k: ShapeKind) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] w-[calc(100vw-1.5rem)] max-w-[560px] overflow-hidden p-0 sm:w-full">
        <DialogHeader className="px-6 pt-6 text-left">
          <DialogTitle className="flex items-center gap-2 text-base">
            <Shapes className="h-4 w-4 text-primary" /> Shapes
          </DialogTitle>
          <DialogDescription className="text-sm leading-relaxed">
            Pick a shape to drop at the center of your viewport. Drag to move, handles to resize, Inspector to style.
          </DialogDescription>
        </DialogHeader>
        <div className="grid max-h-[60dvh] gap-3 overflow-y-auto p-6 pt-2 sm:grid-cols-2">
          {SHAPES.map((s) => (
            <ShapeCard key={s.kind} s={s} onInsert={(k) => { onInsert(k); onOpenChange(false); }} />
          ))}
        </div>
        <div className="border-t border-border bg-muted/30 px-6 py-3 text-center text-xs text-muted-foreground">
          Tip: double-click canvas text to edit • drag any shape to reposition
        </div>
      </DialogContent>
    </Dialog>
  );
});

export const ShapesToolbar = memo(function ShapesToolbar({ onInsert }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="absolute left-4 top-1/2 z-20 hidden -translate-y-1/2 flex-col gap-2 rounded-2xl border border-border bg-card/95 p-3 shadow-xl backdrop-blur-xl sm:flex">
        <div className="flex items-center justify-between px-1">
          <span className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Shapes</span>
          <button
            onClick={() => setOpen(true)}
            aria-label="Browse all shapes"
            className="rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <Shapes className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="flex flex-col gap-2">
          {SHAPES.map((s) => (
            <button
              key={s.kind}
              onClick={() => onInsert(s.kind)}
              title={`Insert ${s.label}`}
              aria-label={`Insert ${s.label}`}
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground shadow-sm transition-all hover:bg-foreground hover:text-background hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {s.icon}
            </button>
          ))}
        </div>
        <div className="mx-1 h-px bg-border" />
        <button
          onClick={() => setOpen(true)}
          className="rounded-xl bg-primary px-3 py-2 text-xs font-medium text-primary-foreground hover:bg-primary/90"
        >
          Browse
        </button>
        <p className="max-w-[88px] px-1 text-center text-[10px] leading-tight text-muted-foreground">Drag • resize • style in Inspector</p>
      </div>
      <ShapesDialog open={open} onOpenChange={setOpen} onInsert={onInsert} />
    </>
  );
});

export const ShapesToolbarMobile = memo(function ShapesToolbarMobile({ onInsert, offsetTop }: Props & { offsetTop?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className={`absolute left-1/2 z-20 flex max-w-[calc(100vw-1rem)] -translate-x-1/2 items-center gap-1 rounded-full border border-border bg-card/95 px-2 py-2 shadow-xl backdrop-blur-xl sm:hidden ${offsetTop ? "top-[7.25rem]" : "top-[4.75rem]"}`}>
        <span className="hidden pl-2 pr-1 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground min-[380px]:inline">Shapes</span>
        <div className="hidden h-4 w-px bg-border min-[380px]:block" />
        {SHAPES.map((s) => (
          <button
            key={s.kind}
            onClick={() => onInsert(s.kind)}
            aria-label={`Insert ${s.label}`}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-muted text-muted-foreground transition-colors hover:bg-foreground hover:text-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {s.icon}
          </button>
        ))}
        <div className="h-6 w-px bg-border" />
        <button
          onClick={() => setOpen(true)}
          aria-label="Open shapes dialog"
          className="flex h-11 w-11 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm"
        >
          <Shapes className="h-4 w-4" />
        </button>
      </div>
      {/* Mobile uses same Dialog — fully responsive */}
      <ShapesDialog open={open} onOpenChange={setOpen} onInsert={onInsert} />
    </>
  );
});
