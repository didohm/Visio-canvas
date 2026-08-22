import { useState, useEffect, useCallback, useRef, memo } from "react";
import { X, StickyNote, Trash2, Copy, Layers, Palette, Check, Ban } from "lucide-react";
import type { BoardItem, ShapeKind } from "@/lib/canvas-types";
import { SHAPE_DEFAULTS } from "@/lib/canvas-types";
import { extractPaletteFromUrl, extractPaletteFromUrlCached, PRESET_SWATCHES } from "@/utils/color-palette";

interface Props {
  item: BoardItem | null;
  onClose: () => void;
  onUpdate: (updates: Partial<BoardItem>) => void;
  /** optimistic cache-only write (no network) — for continuous controls like radius drag */
  onPreviewUpdate?: (updates: Partial<BoardItem>) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onBringToFront: () => void;
  onSendToBack: () => void;
  onCreateShapeWithColor?: (color: string) => void;
}

const STROKE_WIDTHS = [0, 1, 2, 4, 6, 8] as const;

function isValidHex(v: string) {
  return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v.trim());
}
function normalizeHex(v: string) {
  const t = v.trim();
  if (!t) return "";
  if (t.startsWith("#")) return t;
  if (/^[0-9a-fA-F]{3}$|^[0-9a-fA-F]{6}$/.test(t)) return `#${t}`;
  return t;
}

// ——— memoized sub-components (rerender-memo) ———

const SectionLabel = memo(function SectionLabel({ children }: { children: React.ReactNode }) {
  return <div className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">{children}</div>;
});

const PresetRow = memo(function PresetRow({ onPick, active }: { onPick: (c: string) => void; active?: string }) {
  return (
    <div className="flex flex-wrap gap-2">
      {PRESET_SWATCHES.map((c) => {
        const isActive = active?.toLowerCase() === c.toLowerCase();
        return (
          <button
            key={c}
            onClick={() => onPick(c)}
            aria-label={`Set color ${c}`}
            title={c}
            className={`h-8 w-8 rounded-full border shadow-sm transition-all hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${isActive ? "ring-2 ring-primary ring-offset-2" : "border-border"}`}
            style={{ background: c }}
          />
        );
      })}
      {/* transparent */}
      <button
        onClick={() => onPick("transparent")}
        aria-label="No fill"
        title="No fill / transparent"
        className={`flex h-8 w-8 items-center justify-center rounded-full border bg-[linear-gradient(45deg,#ccc_25%,transparent_25%,transparent_75%,#ccc_75%,#ccc),linear-gradient(45deg,#ccc_25%,transparent_25%,transparent_75%,#ccc_75%,#ccc)] bg-[length:8px_8px] bg-[position:0_0,4px_4px] shadow-sm hover:scale-105 ${active === "transparent" ? "ring-2 ring-primary ring-offset-2" : "border-border"}`}
      >
        <Ban className="h-3.5 w-3.5 text-white drop-shadow" />
      </button>
    </div>
  );
});

const StrokeWidthPicker = memo(function StrokeWidthPicker({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex items-center gap-1 rounded-full bg-muted p-1">
      {STROKE_WIDTHS.map((w) => (
        <button
          key={w}
          onClick={() => onChange(w)}
          className={`min-h-[32px] flex-1 rounded-full px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${value === w ? "bg-card text-foreground shadow-sm border border-border" : "text-muted-foreground hover:text-foreground"}`}
          aria-label={`Stroke ${w}px`}
          aria-pressed={value === w}
        >
          {w === 0 ? "None" : `${w}px`}
        </button>
      ))}
    </div>
  );
});

const CORNER_RADIUS_MAX = 64;
const CORNER_RADIUS_DEFAULT = 12;
const RADIUS_COMMIT_DELAY_MS = 150;

// rerender-memo: drag state lives here so the Inspector/Canvas don't re-render per tick.
// Two-phase write: onPreview fires on EVERY tick (optimistic cache-only → instant canvas),
// onCommit is debounced (150ms trailing) and hits Supabase via updateItem.
const CornerRadiusSlider = memo(function CornerRadiusSlider({
  value,
  onPreview,
  onCommit,
}: {
  value: number;
  onPreview: (v: number) => void;
  onCommit: (v: number) => void;
}) {
  const [radius, setRadius] = useState(value);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRef = useRef<number | null>(null);
  const commitRef = useRef(onCommit);
  useEffect(() => { commitRef.current = onCommit; });

  // sync external changes (undo / duplicate) unless user is mid-edit in an input
  useEffect(() => {
    if (document.activeElement?.tagName === "INPUT") return;
    setRadius(value);
  }, [value]);

  // flush an un-committed drag value on unmount — never lose the final position
  useEffect(() => {
    return () => {
      if (timerRef.current !== null) clearTimeout(timerRef.current);
      const pending = pendingRef.current;
      if (pending !== null) {
        pendingRef.current = null;
        commitRef.current(pending);
      }
    };
  }, []);

  const commitNow = useCallback((v: number) => {
    if (timerRef.current !== null) { clearTimeout(timerRef.current); timerRef.current = null; }
    pendingRef.current = null;
    onCommit(v);
  }, [onCommit]);

  const handleChange = useCallback((v: number) => {
    const clamped = Math.min(CORNER_RADIUS_MAX, Math.max(0, Math.round(v)));
    setRadius(clamped);
    onPreview(clamped); // instant visual — cache-only, no network
    pendingRef.current = clamped;
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    // debounce only the persistence write
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      pendingRef.current = null;
      onCommit(clamped);
    }, RADIUS_COMMIT_DELAY_MS);
  }, [onPreview, onCommit]);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-foreground">Corner radius</span>
        <span className="rounded-full bg-card border border-border px-2 py-0.5 font-mono text-xs text-muted-foreground">{radius}px</span>
      </div>
      <input
        type="range"
        min={0}
        max={CORNER_RADIUS_MAX}
        step={1}
        value={radius}
        onChange={(e) => handleChange(Number(e.target.value))}
        onPointerUp={(e) => commitNow(Number((e.target as HTMLInputElement).value))}
        onBlur={() => commitNow(radius)}
        style={{ accentColor: "var(--accent)" }}
        className="h-11 w-full cursor-pointer focus-visible:outline-none"
        aria-label="Corner radius"
      />
      {/* live preview — mirrors the stroke-width preview pattern */}
      <div className="flex h-10 items-center justify-center rounded-xl border border-dashed border-border bg-card">
        <div
          className="h-7 w-16 border border-border bg-foreground"
          style={{ borderRadius: Math.min(radius, 14), opacity: 0.85 }}
          aria-hidden
        />
      </div>
    </div>
  );
});

export const InspectorPanel = memo(function InspectorPanel({
  item,
  onClose,
  onUpdate,
  onPreviewUpdate,
  onDuplicate,
  onDelete,
  onBringToFront,
  onSendToBack,
  onCreateShapeWithColor,
}: Props) {
  const [notes, setNotes] = useState("");
  const [palette, setPalette] = useState<string[]>([]);
  const [paletteError, setPaletteError] = useState<string | null>(null);
  const [paletteLoading, setPaletteLoading] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  // Cache palette per itemId to avoid re-extracting when same image is re-selected
  // (signed URLs rotate, but itemId is stable). Uses ref to persist across selections.
  const paletteCacheRef = useRef<Map<string, { colors: string[]; error: string | null }>>(new Map());

  // local fill / stroke inputs to avoid jank on every keystroke
  const [fillInput, setFillInput] = useState("");
  const [strokeInput, setStrokeInput] = useState("");
  const fillColorRef = useRef<HTMLInputElement>(null);
  const strokeColorRef = useRef<HTMLInputElement>(null);

  const itemId = item?.id ?? null;
  const itemNotes = item?.notes ?? "";
  const isImage = item?.type === "image";
  const isText = item?.type === "text";
  const kind = (item?.type ?? "") as ShapeKind;
  const isShape = !!item && (["rect", "circle", "line", "arrow"] as string[]).includes(item.type);
  const isLineLike = kind === "line" || kind === "arrow";
  const imageUrl = isImage ? (item?.image_url ?? null) : null;
  const meta = (item?.metadata ?? {}) as Record<string, any>;
  const fill: string | undefined = meta.fill;
  const stroke: string | undefined = meta.stroke;
  const strokeWidth: number = typeof meta.strokeWidth === "number" ? meta.strokeWidth : 2;
  // matches CanvasShape getShapeMeta default (12)
  const cornerRadius: number = typeof meta.cornerRadius === "number" ? meta.cornerRadius : CORNER_RADIUS_DEFAULT;

  // defaults per kind
  const defaultFill = isText ? "#111827" : SHAPE_DEFAULTS[kind as ShapeKind]?.fill ?? "#E8E6F7";
  const defaultStroke = SHAPE_DEFAULTS[kind as ShapeKind]?.stroke ?? "#111827";
  const effectiveFill = fill ?? defaultFill;
  const effectiveStroke = stroke ?? defaultStroke;

  // sync notes + color inputs when selection changes (primitive deps only)
  useEffect(() => {
    if (!itemId) return;
    setNotes(itemNotes);
    setFillInput(fill ?? "");
    setStrokeInput(stroke ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemId]);

  // keep inputs in sync if external update changes metadata while same item selected (e.g., undo)
  useEffect(() => {
    // only sync if user isn't actively typing (avoid cursor jump)
    if (document.activeElement?.tagName === "INPUT") return;
    setFillInput(fill ?? "");
    setStrokeInput(stroke ?? "");
  }, [fill, stroke]);

  // palette extraction — cached per itemId to avoid re-extract on re-select
  useEffect(() => {
    if (!isImage || !imageUrl || !itemId) {
      setPalette([]);
      setPaletteError(null);
      setPaletteLoading(false);
      return;
    }
    // Reuse cached palette for same itemId (signed URL may rotate but itemId is stable)
    const cached = paletteCacheRef.current.get(itemId);
    if (cached) {
      setPalette(cached.colors);
      setPaletteError(cached.error);
      setPaletteLoading(false);
      return;
    }
    let cancelled = false;
    // module-level cache + inflight dedupe (js-cache-function-results) — no AbortController:
    // a shared in-flight promise must not be killed when one consumer unmounts
    setPalette([]);
    setPaletteError(null);
    setPaletteLoading(true);
    extractPaletteFromUrlCached(imageUrl, 5)
      .then(({ colors, error }) => {
        if (cancelled) return;
        const entry = { colors, error: error ?? null };
        paletteCacheRef.current.set(itemId, entry);
        setPalette(colors);
        setPaletteError(error ?? null);
        setPaletteLoading(false);
      })
      .catch((e) => {
        if (!cancelled) {
          const msg = e?.message ?? "Extraction failed";
          paletteCacheRef.current.set(itemId, { colors: [], error: msg });
          setPaletteError(msg);
          setPaletteLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isImage, imageUrl, itemId]);

  const handleNotesBlur = useCallback(() => {
    if (!item) return;
    const trimmed = notes;
    if (trimmed !== (item.notes ?? "")) onUpdate({ notes: trimmed });
  }, [item, notes, onUpdate]);

  const handleCopy = useCallback(async (color: string) => {
    try {
      await navigator.clipboard.writeText(color);
      setCopied(color);
      setTimeout(() => setCopied(null), 1200);
    } catch {
      // silent — no toast spam
    }
  }, []);

  const commitFill = useCallback(
    (raw: string) => {
      if (!item) return;
      const v = normalizeHex(raw);
      if (v === "" || v.toLowerCase() === "transparent") {
        onUpdate({ metadata: { ...(item.metadata as any), fill: "transparent" } } as any);
        return;
      }
      if (!isValidHex(v)) return;
      onUpdate({ metadata: { ...(item.metadata as any), fill: v } } as any);
    },
    [item, onUpdate]
  );

  const commitStroke = useCallback(
    (raw: string) => {
      if (!item) return;
      const v = normalizeHex(raw);
      if (!v) return;
      if (!isValidHex(v)) return;
      onUpdate({ metadata: { ...(item.metadata as any), stroke: v } } as any);
    },
    [item, onUpdate]
  );

  const handlePickFill = useCallback(
    (color: string) => {
      if (!item) return;
      onUpdate({ metadata: { ...(item.metadata as any), fill: color } } as any);
      setFillInput(color === "transparent" ? "" : color);
    },
    [item, onUpdate]
  );

  const handlePickStroke = useCallback(
    (color: string) => {
      if (!item) return;
      onUpdate({ metadata: { ...(item.metadata as any), stroke: color } } as any);
      setStrokeInput(color);
    },
    [item, onUpdate]
  );

  const handlePalettePick = useCallback(
    (color: string) => {
      if (isShape || isText) {
        handlePickFill(color);
        return;
      }
      if (isImage && onCreateShapeWithColor) {
        onCreateShapeWithColor(color);
      } else {
        handleCopy(color);
      }
    },
    [isShape, isText, isImage, onCreateShapeWithColor, handlePickFill, handleCopy]
  );

  if (!item) return null;

  const typeLabel = isText ? "Text" : isImage ? "Image" : isShape ? kind : item.type;

  return (
    <div className="absolute inset-x-3 bottom-[4.75rem] z-20 flex max-h-[min(58dvh,34rem)] flex-col overflow-hidden rounded-2xl border border-border bg-card/95 shadow-xl backdrop-blur-xl md:inset-x-auto md:bottom-4 md:left-auto md:right-4 md:top-16 md:max-h-[calc(100dvh-5rem)] md:w-[360px] animate-in fade-in slide-in-from-right-2 duration-200">
      {/* header */}
      <div className="flex shrink-0 items-center justify-between border-b border-border px-4 py-3">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold tracking-tight text-card-foreground">Inspector</h3>
          <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium uppercase tracking-widest text-muted-foreground">{typeLabel}</span>
        </div>
        <button
          onClick={onClose}
          className="flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label="Close inspector"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 [scrollbar-width:thin]">
        <div className="space-y-5">
          {/* quick actions */}
          <div className="grid grid-cols-4 gap-2 md:grid-cols-2">
            <button
              onClick={onDuplicate}
              className="flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl border border-border bg-card px-2 py-2 text-xs font-medium text-foreground hover:bg-muted md:flex-row md:gap-1.5"
            >
              <Copy className="h-4 w-4 shrink-0" /> <span className="hidden sm:inline md:inline">Duplicate</span><span className="sm:hidden md:hidden text-[10px]">Copy</span>
            </button>
            <button
              onClick={onDelete}
              className="flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl border border-destructive/20 bg-destructive/5 px-2 py-2 text-xs font-medium text-destructive hover:bg-destructive/10 md:flex-row md:gap-1.5"
            >
              <Trash2 className="h-4 w-4 shrink-0" /> Delete
            </button>
            <button
              onClick={onBringToFront}
              className="flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl border border-border bg-card px-2 py-2 text-xs font-medium text-foreground hover:bg-muted md:flex-row md:gap-1.5"
            >
              <Layers className="h-4 w-4 shrink-0" /> Front
            </button>
            <button
              onClick={onSendToBack}
              className="flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl border border-border bg-card px-2 py-2 text-xs font-medium text-foreground hover:bg-muted md:flex-row md:gap-1.5"
            >
              <Layers className="h-4 w-4 shrink-0 rotate-180" /> Back
            </button>
          </div>

          {/* notes */}
          <div className="space-y-2">
            <label className="flex items-center gap-1.5 text-xs font-medium text-foreground">
              <StickyNote className="h-3.5 w-3.5 text-muted-foreground" /> Notes
            </label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              onBlur={handleNotesBlur}
              placeholder="Add a note…"
              rows={3}
              className="min-h-[72px] w-full resize-none rounded-xl border border-input bg-background px-3 py-2.5 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground outline-none focus:border-ring focus:ring-2 focus:ring-ring/20"
            />
          </div>

          {/* appearance — simplified, context-aware */}
          {(isShape || isText) && (
            <div className="space-y-4 rounded-2xl border border-border bg-muted/30 p-4">
              <SectionLabel>{isText ? "Text color" : isLineLike ? "Stroke" : "Appearance"}</SectionLabel>

              {/* Fill — hidden for line/arrow, shown as Color for text */}
              {!isLineLike && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-foreground">{isText ? "Color" : "Fill"}</span>
                    {fill === "transparent" && <span className="text-[11px] text-muted-foreground">Transparent</span>}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => fillColorRef.current?.click()}
                      className="relative h-11 w-11 shrink-0 overflow-hidden rounded-xl border border-border shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      style={{ background: fill === "transparent" ? undefined : effectiveFill }}
                      aria-label="Pick fill color"
                    >
                      {fill === "transparent" && (
                        <span className="absolute inset-0 flex items-center justify-center bg-[linear-gradient(45deg,#e5e7eb_25%,transparent_25%,transparent_75%,#e5e7eb_75%,#e5e7eb),linear-gradient(45deg,#e5e7eb_25%,transparent_25%,transparent_75%,#e5e7eb_75%,#e5e7eb)] bg-[length:8px_8px] bg-[position:0_0,4px_4px]">
                          <Ban className="h-4 w-4 text-muted-foreground" />
                        </span>
                      )}
                    </button>
                    <input ref={fillColorRef} type="color" value={effectiveFill === "transparent" ? "#E8E6F7" : effectiveFill} onChange={(e) => handlePickFill(e.target.value)} className="sr-only" tabIndex={-1} aria-label="Pick fill color" />
                    <div className="relative flex-1">
                      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">#</span>
                      <input
                        value={fillInput.replace(/^#/, "")}
                        onChange={(e) => setFillInput(`#${e.target.value.replace(/#/g, "")}`)}
                        onBlur={() => commitFill(fillInput)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            commitFill(fillInput);
                            (e.target as HTMLInputElement).blur();
                          }
                        }}
                        placeholder={defaultFill.replace("#", "")}
                        spellCheck={false}
                        className="h-11 w-full rounded-xl border border-input bg-background pl-7 pr-3 font-mono text-sm uppercase tracking-wide outline-none focus:border-ring focus:ring-2 focus:ring-ring/20"
                      />
                    </div>
                  </div>
                  <PresetRow onPick={handlePickFill} active={fill} />
                </div>
              )}

              {/* Stroke */}
              <div className="space-y-2">
                <span className="text-xs font-medium text-foreground">Stroke</span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => strokeColorRef.current?.click()}
                    className="h-11 w-11 shrink-0 rounded-xl border border-border shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    style={{ background: effectiveStroke }}
                    aria-label="Pick stroke color"
                  />
                  <input ref={strokeColorRef} type="color" value={effectiveStroke} onChange={(e) => handlePickStroke(e.target.value)} className="sr-only" tabIndex={-1} aria-label="Pick stroke color" />
                  <div className="relative flex-1">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">#</span>
                    <input
                      value={strokeInput.replace(/^#/, "")}
                      onChange={(e) => setStrokeInput(`#${e.target.value.replace(/#/g, "")}`)}
                      onBlur={() => commitStroke(strokeInput)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          commitStroke(strokeInput);
                          (e.target as HTMLInputElement).blur();
                        }
                      }}
                      placeholder={defaultStroke.replace("#", "")}
                      spellCheck={false}
                      className="h-11 w-full rounded-xl border border-input bg-background pl-7 pr-3 font-mono text-sm uppercase tracking-wide outline-none focus:border-ring focus:ring-2 focus:ring-ring/20"
                    />
                  </div>
                </div>
              </div>

              {/* Stroke width — only for shapes, not text */}
              {isShape && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-foreground">Stroke width</span>
                    <span className="rounded-full bg-card border border-border px-2 py-0.5 font-mono text-xs text-muted-foreground">{strokeWidth}px</span>
                  </div>
                  <StrokeWidthPicker value={strokeWidth} onChange={(v) => onUpdate({ metadata: { ...(item.metadata as any), strokeWidth: v } } as any)} />
                  {/* visual preview */}
                  <div className="flex h-8 items-center justify-center rounded-xl border border-dashed border-border bg-card">
                    <div className="w-24 rounded-full bg-foreground" style={{ height: Math.max(2, strokeWidth), opacity: strokeWidth === 0 ? 0.15 : 1 }} />
                  </div>
                </div>
              )}

              {/* Corner radius — rects only (Konva Circle/Line/Arrow don't use it) */}
              {isShape && kind === "rect" && (
                <CornerRadiusSlider
                  value={cornerRadius}
                  onPreview={(v) => onPreviewUpdate?.({ metadata: { ...(item.metadata as any), cornerRadius: v } } as any)}
                  onCommit={(v) => onUpdate({ metadata: { ...(item.metadata as any), cornerRadius: v } } as any)}
                />
              )}
            </div>
          )}

          {/* palette — responsive */}
          {isImage && (
            <div className="space-y-3 rounded-2xl border border-border bg-muted/30 p-4">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Palette className="h-3.5 w-3.5 text-muted-foreground" /> Palette
                </span>
                <button
                  onClick={() => {
                    if (!imageUrl) return;
                    setPaletteLoading(true);
                    setPaletteError(null);
                    extractPaletteFromUrl(imageUrl, 5).then(({ colors, error }) => {
                      setPalette(colors);
                      setPaletteError(error ?? null);
                      setPaletteLoading(false);
                    });
                  }}
                  className="min-h-[32px] rounded-full bg-card px-3 text-xs font-medium border border-border hover:bg-muted"
                >
                  Refresh
                </button>
              </div>

              {paletteLoading ? (
                <div className="grid grid-cols-5 gap-2">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <div key={i} className="h-14 animate-pulse rounded-xl bg-muted sm:h-16" />
                  ))}
                </div>
              ) : paletteError ? (
                <div className="rounded-xl bg-destructive/10 p-3 text-xs leading-relaxed text-destructive">
                  <p className="font-medium">{paletteError}</p>
                  <p className="mt-1 text-[11px] opacity-80">We sample a downscaled canvas and cluster colors — may fail if the image blocks cross-origin reads.</p>
                </div>
              ) : palette.length ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-5 gap-2 sm:gap-3">
                    {palette.map((c) => (
                      <div key={c} className="group flex flex-col gap-1.5">
                        <button
                          onClick={() => handlePalettePick(c)}
                          aria-label={`Use ${c}`}
                          title={`Tap to ${isImage ? "create shape" : "apply fill"} • right-click to copy`}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            handleCopy(c);
                          }}
                          className="relative aspect-square w-full overflow-hidden rounded-xl border border-border shadow-sm transition hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          style={{ background: c }}
                        >
                          {copied === c && (
                            <span className="absolute inset-0 flex items-center justify-center bg-black/45">
                              <Check className="h-5 w-5 text-white" />
                            </span>
                          )}
                        </button>
                        <span className="truncate text-center font-mono text-[10px] leading-none text-muted-foreground">{c}</span>
                        <button
                          onClick={() => handleCopy(c)}
                          aria-label={`Copy ${c}`}
                          className="flex min-h-[28px] items-center justify-center gap-1 rounded-full bg-card px-2 text-[11px] font-medium border border-border hover:bg-muted"
                        >
                          {copied === c ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />} {copied === c ? "Copied" : "Copy"}
                        </button>
                        <button
                          onClick={() => handlePalettePick(c)}
                          className="flex min-h-[28px] items-center justify-center rounded-full bg-primary px-2 text-[11px] font-medium text-primary-foreground hover:bg-primary/90"
                        >
                          {isImage ? "Shape" : "Apply"}
                        </button>
                      </div>
                    ))}
                  </div>
                  <p className="text-[11px] leading-relaxed text-muted-foreground">
                    Tap a swatch to {isImage ? "create a matching shape" : "fill the selection"}. Copy saves the hex to clipboard.
                  </p>
                </div>
              ) : (
                <p className="rounded-xl bg-card border border-dashed border-border p-3 text-center text-xs text-muted-foreground">No palette yet — image may still be loading.</p>
              )}
            </div>
          )}

          {/* geometry */}
          <div className="rounded-xl bg-muted/50 p-3 font-mono text-xs leading-relaxed text-muted-foreground">
            <div className="grid grid-cols-3 gap-2 text-center">
              <span className="rounded-lg bg-card border border-border px-2 py-1.5">x {Math.round(item.x)}</span>
              <span className="rounded-lg bg-card border border-border px-2 py-1.5">y {Math.round(item.y)}</span>
              <span className="rounded-lg bg-card border border-border px-2 py-1.5">r {Math.round(item.rotation)}°</span>
              <span className="rounded-lg bg-card border border-border px-2 py-1.5">w {Math.round(item.width)}</span>
              <span className="rounded-lg bg-card border border-border px-2 py-1.5">h {Math.round(item.height)}</span>
              <span className="rounded-lg bg-card border border-border px-2 py-1.5">z {item.z_index}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
