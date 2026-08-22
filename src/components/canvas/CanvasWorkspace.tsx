import { useState, useRef, useCallback, useEffect, useMemo, lazy, Suspense, useDeferredValue, useTransition } from "react";
import { Stage, Layer } from "react-konva";
import { Link } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { ArrowLeft, Search, ZoomIn, ZoomOut, Download, Maximize2, X } from "lucide-react";
import { toast } from "sonner";
import { CanvasImage } from "./CanvasImage";
import { CanvasText } from "./CanvasText";
import { CanvasShape } from "./CanvasShape";
import { DotGrid } from "./DotGrid";
import { FloatingDock } from "./FloatingDock";
import { CanvasContextMenu } from "./CanvasContextMenu";
import { CanvasMinimap } from "./CanvasMinimap";
import { ShapesToolbar, ShapesToolbarMobile } from "./ShapesToolbar";

// bundle-dynamic-imports: inspector is heavy (colorthief + palette) — load only when needed
const InspectorPanel = lazy(() => import("./InspectorPanel").then((m) => ({ default: m.InspectorPanel })) );
import { useUndoStack } from "@/hooks/use-undo-stack";
import type { Board, BoardItem } from "@/lib/canvas-types";
import { SHAPE_DEFAULTS, type ShapeKind } from "@/lib/canvas-types";

// bundle-dynamic-imports: heavy AI overlay only when needed
const AiPromptOverlay = lazy(() => import("./AiPromptOverlay").then((m) => ({ default: m.AiPromptOverlay })));

interface Props {
  board: Board;
  items: BoardItem[];
  onTitleChange: (title: string) => void;
}

// js-cache-function-results: memoize maxZ calc
const zIndexMap = new WeakMap<BoardItem[], number>();
function getMaxZ(items: BoardItem[]): number {
  if (zIndexMap.has(items)) return zIndexMap.get(items)!;
  let max = -1;
  for (let i = 0; i < items.length; i++) {
    if (items[i].z_index > max) max = items[i].z_index;
  }
  zIndexMap.set(items, max);
  return max;
}

export function CanvasWorkspace({ board, items, onTitleChange }: Props) {
  // Transient refs for 60fps pan — rerender-use-ref-transient-values
  const stagePosRef = useRef({ x: 0, y: 0 });
  const stageScaleRef = useRef(1);
  const [stagePos, setStagePos] = useState({ x: 0, y: 0 });
  const [stageScale, setStageScale] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tool, setTool] = useState<"select" | "upload" | "text">("select");
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleValue, setTitleValue] = useState(board.title);
  const [canvasSearch, setCanvasSearch] = useState("");
  const [showInspector, setShowInspector] = useState(false);
  const [showMobileSearch, setShowMobileSearch] = useState(false);
  const [isPending, startTransition] = useTransition();

  const stageRef = useRef<any>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [stageSize, setStageSize] = useState({ width: 800, height: 600 });
  const queryClient = useQueryClient();
  const { push: pushUndo, pop: popUndo } = useUndoStack();
  const clipboardRef = useRef<BoardItem | null>(null);
  const [showAiGenerate, setShowAiGenerate] = useState(false);

  const isSpaceDownRef = useRef(false);
  const [isPanning, setIsPanning] = useState(false);

  const [contextMenu, setContextMenu] = useState<{
    visible: boolean; x: number; y: number; itemId: string | null; itemType: string | null; hasImageUrl: boolean;
  }>({ visible: false, x: 0, y: 0, itemId: null, itemType: null, hasImageUrl: false });

  // Keep refs in sync without extra renders
  useEffect(() => {
    stagePosRef.current = stagePos;
  }, [stagePos]);
  useEffect(() => {
    stageScaleRef.current = stageScale;
  }, [stageScale]);

  // rerender-split-combined-hooks: isolated resize observer
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const ro = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect;
      setStageSize({ width, height });
    });
    ro.observe(container);
    return () => ro.disconnect();
  }, []);

  // Spacebar pan — separate hook, primitive deps only
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === "Space" && !isSpaceDownRef.current) {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA") return;
        e.preventDefault();
        isSpaceDownRef.current = true;
        setIsPanning(true);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        isSpaceDownRef.current = false;
        setIsPanning(false);
      }
    };
    // client-passive-event-listeners not applicable — we call preventDefault
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  // js-index-maps: O(1) lookup for items
  const itemsById = useMemo(() => {
    const m = new Map<string, BoardItem>();
    for (const it of items) m.set(it.id, it);
    return m;
  }, [items]);

  const selectedItem = useMemo(() => (selectedId ? itemsById.get(selectedId) ?? null : null), [selectedId, itemsById]);

  // advanced-event-handler-refs: latest items accessible from stable callbacks
  const itemsRef = useRef<BoardItem[]>(items);
  const itemsByIdRef = useRef<Map<string, BoardItem>>(new Map());
  useEffect(() => {
    itemsRef.current = items;
    itemsByIdRef.current = itemsById;
  }, [items, itemsById]);

  // rerender-derived-state + useDeferredValue: filter without blocking pan
  const deferredSearch = useDeferredValue(canvasSearch);
  const filteredItems = useMemo(() => {
    const qRaw = deferredSearch.trim();
    if (!qRaw) return items;
    const q = qRaw.toLowerCase();
    // js-early-exit: single-char queries show all to avoid jank
    if (q.length < 2) return items;
    // js-combine-iterations single pass filter
    const out: BoardItem[] = [];
    for (const it of items) {
      const hay = `${it.notes ?? ""} ${(it.tags ?? []).join(" ")} ${((it.metadata as unknown as { text?: string })?.text ?? "")}`.toLowerCase();
      if (hay.includes(q)) out.push(it);
    }
    return out;
  }, [items, deferredSearch]);

  // Already sorted by z_index in query — avoid re-sort if possible (rerender-simple-expression-in-memo)
  const sortedItems = useMemo(() => {
    // js-tosorted-immutable for stable sort
    if (filteredItems.length < 2) return filteredItems;
    // check if already sorted to skip work (js-length-check-first)
    let sorted = true;
    for (let i = 1; i < filteredItems.length; i++) {
      if (filteredItems[i - 1].z_index > filteredItems[i].z_index) { sorted = false; break; }
    }
    return sorted ? filteredItems : filteredItems.toSorted((a: BoardItem, b: BoardItem) => a.z_index - b.z_index);
  }, [filteredItems]);

  // viewport culling — skip off-screen Konva nodes (keeps selected visible)
  const visibleItems = useMemo(() => {
    if (sortedItems.length < 30) return sortedItems;
    const pad = 500;
    const vx = -stagePos.x / stageScale - pad;
    const vy = -stagePos.y / stageScale - pad;
    const vw = stageSize.width / stageScale + pad * 2;
    const vh = stageSize.height / stageScale + pad * 2;
    const maxX = vx + vw;
    const maxY = vy + vh;
    const out: BoardItem[] = [];
    let sel: BoardItem | null = null;
    for (const it of sortedItems) {
      const isSelected = it.id === selectedId;
      if (isSelected) sel = it;
      const x1 = it.x;
      const y1 = it.y;
      const x2 = it.x + it.width;
      const y2 = it.y + it.height;
      if (x2 < vx || x1 > maxX || y2 < vy || y1 > maxY) {
        if (!isSelected) continue;
      }
      out.push(it);
    }
    if (sel && !out.includes(sel)) out.push(sel);
    return out;
  }, [sortedItems, stagePos, stageScale, stageSize, selectedId]);

  const handleWheel = useCallback((e: any) => {
    e.evt.preventDefault();
    const scaleBy = 1.08;
    const stage = stageRef.current;
    if (!stage) return;
    const oldScale = stage.scaleX();
    const pointer = stage.getPointerPosition();
    if (!pointer) return;
    const mousePointTo = {
      x: (pointer.x - stage.x()) / oldScale,
      y: (pointer.y - stage.y()) / oldScale,
    };
    const direction = e.evt.deltaY > 0 ? -1 : 1;
    const newScale = Math.min(Math.max(oldScale * Math.pow(scaleBy, direction), 0.1), 8);
    // rerender-functional-setstate + batch DOM via single state update
    stageScaleRef.current = newScale;
    setStageScale(newScale);
    const nextPos = {
      x: pointer.x - mousePointTo.x * newScale,
      y: pointer.y - mousePointTo.y * newScale,
    };
    stagePosRef.current = nextPos;
    setStagePos(nextPos);
  }, []);

  const zoomIn = useCallback(() => {
    const newScale = Math.min(stageScaleRef.current * 1.25, 8);
    stageScaleRef.current = newScale;
    setStageScale(newScale);
  }, []);
  const zoomOut = useCallback(() => {
    const newScale = Math.max(stageScaleRef.current / 1.25, 0.1);
    stageScaleRef.current = newScale;
    setStageScale(newScale);
  }, []);
  const resetView = useCallback(() => {
    stagePosRef.current = { x: 0, y: 0 };
    stageScaleRef.current = 1;
    setStagePos({ x: 0, y: 0 });
    setStageScale(1);
  }, []);

  // Optimistic updateItem — avoids waterfall invalidate (server-parallel-fetching pattern)
  const updateItem = useMutation({
    mutationFn: async (updates: Partial<BoardItem> & { id: string }) => {
      const { id, ...data } = updates;
      // strip undefined to avoid overwriting
      const clean: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(data)) if (v !== undefined) clean[k] = v;
      const { error } = await (supabase.from("board_items") as any).update(clean).eq("id", id);
      if (error) throw error;
    },
    onMutate: async (updates) => {
      await queryClient.cancelQueries({ queryKey: ["board-items", board.id] });
      const prev = queryClient.getQueryData<BoardItem[]>(["board-items", board.id]);
      if (prev) {
        const next = prev.map((it) => (it.id === updates.id ? { ...it, ...updates } : it));
        queryClient.setQueryData(["board-items", board.id], next);
      }
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      if ((ctx as any)?.prev) queryClient.setQueryData(["board-items", board.id], (ctx as any).prev);
      toast.error("Failed to save");
    },
    onSettled: () => {
      // use after() pattern — non-blocking; here we just ensure consistency lazily
      // refetch in background without blocking UI
      queryClient.invalidateQueries({ queryKey: ["board-items", board.id] });
    },
  });

  // Optimistic-only preview — cache write, zero network, no invalidate.
  // For continuous controls (radius drag) so canvas updates every tick;
  // persistence is handled separately by updateItem (debounced by the caller).
  const previewItem = useCallback((updates: Partial<BoardItem> & { id: string }) => {
    queryClient.setQueryData<BoardItem[]>(["board-items", board.id], (prev) =>
      prev ? prev.map((it) => (it.id === updates.id ? { ...it, ...updates } : it)) : prev
    );
  }, [board.id, queryClient]);

  const addItem = useMutation({
    mutationFn: async (item: { type?: string; image_url?: string; source_url?: string; width: number; height: number; x?: number; y?: number; metadata?: any; notes?: string | null; tags?: string[] | null }) => {
      // async-cheap-condition-before-await: compute sync values first
      const centerX = item.x ?? (-stagePosRef.current.x + stageSize.width / 2) / stageScaleRef.current - item.width / 2;
      const centerY = item.y ?? (-stagePosRef.current.y + stageSize.height / 2) / stageScaleRef.current - item.height / 2;
      const maxZ = getMaxZ(items);
      const { data: { session } } = await supabase.auth.getSession();
      const { data, error } = await supabase.from("board_items").insert({
        board_id: board.id,
        type: item.type || "image",
        image_url: item.image_url || null,
        source_url: item.source_url || null,
        x: centerX,
        y: centerY,
        width: item.width,
        height: item.height,
        z_index: maxZ + 1,
        user_id: session?.user?.id,
        metadata: item.metadata || {},
      }).select("id").single();
      if (error) throw error;
      return data;
    },
    onSuccess: (data) => {
      if (data) pushUndo({ type: "add", itemId: data.id });
      queryClient.invalidateQueries({ queryKey: ["board-items", board.id] });
    },
    onError: () => toast.error("Failed to add item"),
  });

  const deleteItem = useMutation({
    mutationFn: async (id: string) => {
      const deletedItem = itemsById.get(id);
      const { error } = await supabase.from("board_items").delete().eq("id", id);
      if (error) throw error;
      return deletedItem;
    },
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: ["board-items", board.id] });
      const prev = queryClient.getQueryData<BoardItem[]>(["board-items", board.id]);
      if (prev) queryClient.setQueryData(["board-items", board.id], prev.filter((i) => i.id !== id));
      return { prev };
    },
    onSuccess: (deletedItem) => {
      if (deletedItem) pushUndo({ type: "delete", item: deletedItem });
      setSelectedId(null);
      setShowInspector(false);
    },
    onError: (_e, _id, ctx) => {
      if ((ctx as any)?.prev) queryClient.setQueryData(["board-items", board.id], (ctx as any).prev);
      toast.error("Failed to delete");
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["board-items", board.id] }),
  });

  const handleFileUpload = useCallback(
    async (file: File) => {
      // validate early (js-early-exit + client feedback)
      if (file.size > 10 * 1024 * 1024) {
        toast.error("Image too large (max 10MB)");
        return;
      }
      if (!file.type.startsWith("image/")) return;
      const ext = file.name.split(".").pop() || "png";
      const path = `${board.id}/${crypto.randomUUID()}.${ext}`;

      const { error: uploadError } = await supabase.storage.from("board-images").upload(path, file);
      if (uploadError) {
        toast.error("Upload failed");
        return;
      }

      const { data: signedData, error: signError } = await supabase.storage.from("board-images").createSignedUrl(path, 3600);
      if (signError || !signedData?.signedUrl) {
        toast.error("Failed to get image URL");
        return;
      }
      const imageUrl = signedData.signedUrl;
      const img = new window.Image();
      img.onload = () => {
        const maxDim = 400;
        const ratio = Math.min(maxDim / img.width, maxDim / img.height, 1);
        addItem.mutate({
          image_url: imageUrl,
          width: img.width * ratio,
          height: img.height * ratio,
        });
      };
      img.onerror = () => {
        addItem.mutate({ image_url: imageUrl, width: 320, height: 320 });
      };
      img.src = imageUrl;
    },
    [board.id, addItem]
  );

  const handleStageClick = useCallback(
    (e: any) => {
      if (contextMenu.visible) {
        setContextMenu((m) => ({ ...m, visible: false }));
        return;
      }
      if (isPanning) return;
      const isBackground = e.target === e.target.getStage() || e.target.attrs.name === "dot-grid";
      if (!isBackground) return;

      if (tool === "text") {
        const stage = stageRef.current;
        const pointer = stage?.getPointerPosition();
        if (!pointer) return;
        const x = (pointer.x - stagePosRef.current.x) / stageScaleRef.current;
        const y = (pointer.y - stagePosRef.current.y) / stageScaleRef.current;
        addItem.mutate({
          type: "text",
          width: 200,
          height: 30,
          x,
          y,
          metadata: { text: "Text" },
        });
        setTool("select");
        return;
      }
      setSelectedId(null);
      setShowInspector(false);
    },
    [contextMenu.visible, isPanning, tool, addItem]
  );

  const handleItemContextMenu = useCallback((e: any, item: BoardItem) => {
    e.evt.preventDefault();
    setSelectedId(item.id);
    setShowInspector(true);
    setContextMenu({
      visible: true,
      x: e.evt.clientX,
      y: e.evt.clientY,
      itemId: item.id,
      itemType: item.type,
      hasImageUrl: !!item.image_url,
    });
  }, []);

  const handleContextDuplicate = useCallback(
    (itemId: string) => {
      const item = itemsByIdRef.current.get(itemId);
      if (!item) return;
      addItem.mutate({
        type: item.type,
        image_url: item.image_url || undefined,
        source_url: item.source_url || undefined,
        width: item.width,
        height: item.height,
        x: item.x + 30,
        y: item.y + 30,
        metadata: item.metadata as any,
      });
    },
    [addItem]
  );

  const handleContextDownload = useCallback(
    (itemId: string) => {
      const item = itemsByIdRef.current.get(itemId);
      if (!item?.image_url) return;
      const a = document.createElement("a");
      a.href = item.image_url;
      a.download = `image-${item.id.slice(0, 8)}.${(item.image_url.split(".").pop()?.split("?")[0] || "png")}`;
      a.target = "_blank";
      a.rel = "noopener";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    },
    []
  );

  const handleContextBringToFront = useCallback(
    (itemId: string) => {
      const maxZ = getMaxZ(itemsRef.current);
      updateItem.mutate({ id: itemId, z_index: maxZ + 1 });
    },
    [updateItem]
  );

  const handleContextSendToBack = useCallback(
    (itemId: string) => {
      let minZ = Infinity;
      for (const it of itemsRef.current) if (it.z_index < minZ) minZ = it.z_index;
      if (minZ === Infinity) minZ = 0;
      updateItem.mutate({ id: itemId, z_index: minZ - 1 });
    },
    [updateItem]
  );

  const handleContextDelete = useCallback(
    (itemId: string) => {
      deleteItem.mutate(itemId);
    },
    [deleteItem]
  );

  // Stable per-item handlers — js-cache-function-results keyed by itemId.
  // Inline closures in the render map broke memo() on EVERY canvas node per
  // workspace render, so each optimistic tick diffed the whole Konva layer.
  interface ItemHandlers {
    select: () => void;
    update: (updates: Record<string, unknown>) => void;
    context: (e: any) => void;
  }
  const itemHandlersRef = useRef(new Map<string, ItemHandlers>());

  // prune handlers for deleted items
  useEffect(() => {
    const cache = itemHandlersRef.current;
    if (cache.size === 0) return;
    for (const id of [...cache.keys()]) {
      if (!itemsByIdRef.current.has(id)) cache.delete(id);
    }
  }, [items]);

  const getItemHandlers = useCallback((item: BoardItem): ItemHandlers => {
    const cached = itemHandlersRef.current.get(item.id);
    if (cached) return cached;

    const id = item.id;
    const handlers: ItemHandlers = {
      select: () => {
        setSelectedId(id);
        setShowInspector(true);
        const cur = itemsByIdRef.current.get(id);
        if (!cur) return;
        const maxZ = getMaxZ(itemsRef.current);
        if (cur.z_index < maxZ) updateItem.mutate({ id, z_index: maxZ + 1 });
      },
      update: (updates) => {
        const cur = itemsByIdRef.current.get(id);
        if (!cur) return;
        const prev: Record<string, unknown> = {};
        for (const key of Object.keys(updates)) prev[key] = (cur as unknown as Record<string, unknown>)[key];
        pushUndo({ type: "update", itemId: id, prev });
        updateItem.mutate({ id, ...(updates as any) });
      },
      context: (e) => {
        const cur = itemsByIdRef.current.get(id);
        if (!cur) return;
        handleItemContextMenu(e, cur);
      },
    };
    itemHandlersRef.current.set(id, handlers);
    return handlers;
  }, [pushUndo, updateItem, handleItemContextMenu]);

  const handleUndo = useCallback(async () => {
    const action = popUndo();
    if (!action) return;
    if (action.type === "add") {
      await supabase.from("board_items").delete().eq("id", action.itemId);
      setSelectedId(null);
    } else if (action.type === "delete") {
      const { id, created_at, ...rest } = action.item;
      await supabase.from("board_items").insert(rest as any);
    } else if (action.type === "update") {
      await supabase.from("board_items").update(action.prev as any).eq("id", action.itemId);
    }
    queryClient.invalidateQueries({ queryKey: ["board-items", board.id] });
  }, [popUndo, board.id, queryClient]);

  // Keyboard shortcuts — rerender-move-effect-to-event already separated
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (editingTitle) return;
      const mod = e.metaKey || e.ctrlKey;

      if ((e.key === "Delete" || e.key === "Backspace") && selectedId) {
        e.preventDefault();
        deleteItem.mutate(selectedId);
        return;
      }
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        handleUndo();
        return;
      }
      if (mod && e.key.toLowerCase() === "c" && selectedId) {
        const item = itemsById.get(selectedId);
        if (item) clipboardRef.current = item;
        return;
      }
      if (mod && e.key.toLowerCase() === "v") {
        e.preventDefault();
        const clip = clipboardRef.current;
        if (clip) {
          addItem.mutate({
            type: clip.type,
            image_url: clip.image_url || undefined,
            source_url: clip.source_url || undefined,
            width: clip.width,
            height: clip.height,
            x: clip.x + 30,
            y: clip.y + 30,
            metadata: clip.metadata as any,
          });
        }
        return;
      }
      if (e.key === "Escape") {
        setSelectedId(null);
        setShowInspector(false);
        setShowAiGenerate(false);
        setContextMenu((m) => ({ ...m, visible: false }));
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [selectedId, editingTitle, deleteItem, handleUndo, itemsById, addItem]);

  const submitTitle = useCallback(() => {
    setEditingTitle(false);
    const t = titleValue.trim();
    if (t && t !== board.title) onTitleChange(t);
    else setTitleValue(board.title);
  }, [titleValue, board.title, onTitleChange]);

  const handleExport = useCallback(async () => {
    const stage = stageRef.current;
    if (!stage) return;
    try {
      // Use Konva toDataURL for export (bundle-conditional only on action)
      const prevScale = stage.scaleX();
      const prevPos = { x: stage.x(), y: stage.y() };
      // Fit all items for export
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const it of items) {
        minX = Math.min(minX, it.x);
        minY = Math.min(minY, it.y);
        maxX = Math.max(maxX, it.x + it.width);
        maxY = Math.max(maxY, it.y + it.height);
      }
      if (!isFinite(minX)) {
        toast.error("Nothing to export");
        return;
      }
      const pad = 40;
      const w = maxX - minX + pad * 2;
      const h = maxY - minY + pad * 2;
      stage.scale({ x: 1, y: 1 });
      stage.position({ x: -minX + pad, y: -minY + pad });
      stage.width(w);
      stage.height(h);
      const url = stage.toDataURL({ pixelRatio: 2 });
      stage.scale({ x: prevScale, y: prevScale });
      stage.position(prevPos);
      stage.width(stageSize.width);
      stage.height(stageSize.height);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${board.title.replace(/[^a-z0-9]/gi, "-")}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      toast.success("Exported as PNG");
    } catch {
      toast.error("Export failed");
    }
  }, [board.title, items, stageSize.width, stageSize.height]);

  const handleInsertShape = useCallback((kind: ShapeKind) => {
    const defaults = SHAPE_DEFAULTS[kind];
    const base: any = {
      type: kind,
      width: defaults.width,
      height: defaults.height,
      metadata: {
        fill: defaults.fill,
        stroke: defaults.stroke,
        strokeWidth: defaults.strokeWidth,
        cornerRadius: 12,
        ...(kind === "line" || kind === "arrow" ? { points: [0, 0, defaults.width, 0] } : {}),
      },
    };
    addItem.mutate(base);
    setTool("select");
  }, [addItem]);

  const handleCreateShapeWithColor = useCallback((color: string) => {
    const src = selectedItem;
    const x = src ? src.x + src.width + 24 : undefined;
    const y = src ? src.y : undefined;
    addItem.mutate({
      type: "rect",
      width: 140,
      height: 90,
      x,
      y,
      metadata: { fill: color, stroke: "#111827", strokeWidth: 2, cornerRadius: 12 },
    });
  }, [addItem, selectedItem]);

  const selectedForInspector = showInspector ? selectedItem : null;

  return (
    <div
      ref={containerRef}
      role="application"
      aria-label={`Board canvas "${board.title}" — ${items.length} items. Drag to pan, pinch or scroll to zoom, double-click text to edit.`}
      aria-roledescription="canvas"
      className="relative h-[100dvh] w-screen overflow-hidden bg-background"
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
      }}
      onDrop={(e) => {
        e.preventDefault();
        const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith("image/"));
        if (files.length === 0) return;
        if (files.length > 10) {
          toast.error("You can drop a maximum of 10 images at once");
          return;
        }
        // async-parallel: start all uploads concurrently
        files.forEach((file) => handleFileUpload(file));
      }}
    >
      {/* Off-screen list for screen readers */}
      <ul className="sr-only" aria-label="Board items">
        {items.map((it) => (
          <li key={it.id}>
            {it.type} at {Math.round(it.x)},{Math.round(it.y)} {it.notes ? `note: ${it.notes}` : ""} {it.metadata && (it.metadata as any).text ? `text: ${(it.metadata as any).text}` : ""}
          </li>
        ))}
      </ul>
      {/* Top bar — fully responsive, wraps on small screens */}
      <div className="absolute left-0 right-0 top-0 z-20 flex flex-wrap items-center gap-2 px-3 py-3 sm:gap-3 sm:px-4 sm:pt-[max(0.75rem,env(safe-area-inset-top))] md:flex-nowrap">
        <Link
          to="/dashboard"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-card/90 text-muted-foreground shadow-sm backdrop-blur-md transition-colors hover:bg-card hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label="Back to dashboard"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>

        {editingTitle ? (
          <input
            autoFocus
            value={titleValue}
            onChange={(e) => setTitleValue(e.target.value)}
            onBlur={submitTitle}
            onKeyDown={(e) => {
              if (e.key === "Enter") submitTitle();
              if (e.key === "Escape") {
                setTitleValue(board.title);
                setEditingTitle(false);
              }
            }}
            aria-label="Board title"
            className="min-w-0 flex-1 max-w-[200px] rounded-xl border border-ring bg-card/90 px-3 py-2 text-sm font-medium tracking-tight text-foreground shadow-sm backdrop-blur-md outline-none focus:ring-2 focus:ring-ring/20 sm:max-w-[260px] md:flex-none"
          />
        ) : (
          <button
            onClick={() => setEditingTitle(true)}
            className="min-w-0 max-w-[55vw] truncate rounded-xl px-3 py-2 text-sm font-medium tracking-tight text-foreground transition-colors hover:bg-card/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:max-w-[260px]"
            title="Rename board"
          >
            {board.title}
          </button>
        )}

        <span className="hidden items-center gap-1.5 rounded-full bg-card/90 px-2.5 py-1 font-mono text-xs tabular-nums text-muted-foreground shadow-sm backdrop-blur-md md:inline-flex" aria-live="polite">
          {items.length} {items.length === 1 ? "item" : "items"}
          {deferredSearch ? ` • ${filteredItems.length} shown` : ""}
        </span>
        {/* mobile item count pill */}
        <span className="inline-flex items-center rounded-full bg-card/90 px-2 py-1 font-mono text-[11px] tabular-nums text-muted-foreground shadow-sm backdrop-blur-md md:hidden" aria-hidden>
          {items.length}
        </span>

        {/* Desktop search */}
        <div className="relative ml-auto hidden items-center md:flex">
          <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-muted-foreground" aria-hidden />
          <input
            value={canvasSearch}
            onChange={(e) => startTransition(() => setCanvasSearch(e.target.value))}
            placeholder="Filter notes/tags…"
            aria-label="Filter canvas items"
            className="h-9 w-44 rounded-xl border border-input bg-card/90 pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground/70 outline-none backdrop-blur-md focus:border-ring focus:ring-2 focus:ring-ring/20 lg:w-56"
          />
          {isPending && <span className="absolute right-3 h-2 w-2 animate-pulse rounded-full bg-primary" aria-hidden />}
        </div>

        {/* Desktop zoom + export */}
        <div className="hidden items-center gap-1 md:flex">
          <div className="flex items-center gap-1 rounded-full border border-border bg-card/90 p-1 shadow-sm backdrop-blur-md">
            <button onClick={zoomOut} className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="Zoom out"><ZoomOut className="h-4 w-4" /></button>
            <span className="min-w-[3.5ch] text-center font-mono text-xs tabular-nums text-muted-foreground">{Math.round(stageScale * 100)}%</span>
            <button onClick={zoomIn} className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="Zoom in"><ZoomIn className="h-4 w-4" /></button>
            <button onClick={resetView} className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="Reset view"><Maximize2 className="h-3.5 w-3.5" /></button>
          </div>
          <button onClick={handleExport} className="ml-1 flex h-9 items-center gap-1.5 rounded-full border border-border bg-card/90 px-3 text-xs font-medium text-muted-foreground shadow-sm backdrop-blur-md hover:bg-card hover:text-foreground" aria-label="Export board"><Download className="h-3.5 w-3.5" /> <span className="hidden lg:inline">Export</span></button>
        </div>

        {/* Mobile actions */}
        <div className="ml-auto flex items-center gap-1 md:ml-0 md:hidden">
          <button
            onClick={() => setShowMobileSearch((v) => !v)}
            aria-label="Search"
            aria-expanded={showMobileSearch}
            className={`flex h-9 w-9 items-center justify-center rounded-full border shadow-sm backdrop-blur-md ${showMobileSearch ? "bg-primary text-primary-foreground border-primary" : "bg-card/90 text-muted-foreground border-border"}`}
          >
            <Search className="h-4 w-4" />
          </button>
          <button onClick={handleExport} aria-label="Export board" className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-card/90 text-muted-foreground shadow-sm backdrop-blur-md"><Download className="h-4 w-4" /></button>
        </div>
      </div>
      {/* Mobile search bar */}
      {showMobileSearch && (
        <div className="absolute left-3 right-3 top-[3.75rem] z-20 flex items-center gap-2 rounded-2xl border border-border bg-card/95 p-2 shadow-xl backdrop-blur-xl animate-in fade-in slide-in-from-top-2 md:hidden">
          <Search className="ml-2 h-4 w-4 shrink-0 text-muted-foreground" />
          <input
            autoFocus
            value={canvasSearch}
            onChange={(e) => startTransition(() => setCanvasSearch(e.target.value))}
            placeholder="Filter notes/tags…"
            aria-label="Filter canvas items"
            className="h-9 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
          {canvasSearch && (
            <button onClick={() => setCanvasSearch("")} className="mr-1 rounded-full bg-muted px-2 py-1 text-xs">Clear</button>
          )}
          <button onClick={() => setShowMobileSearch(false)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"><X className="h-4 w-4" /></button>
        </div>
      )}

      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length > 10) {
            toast.error("You can upload a maximum of 10 images at once");
            e.target.value = "";
            return;
          }
          files.forEach((file) => handleFileUpload(file));
          e.target.value = "";
        }}
      />

      {/* Konva Stage */}
      <Stage
        ref={stageRef}
        width={stageSize.width}
        height={stageSize.height}
        scaleX={stageScale}
        scaleY={stageScale}
        x={stagePos.x}
        y={stagePos.y}
        draggable={tool === "select" || isPanning}
        style={{ cursor: isPanning ? "grab" : tool === "text" ? "crosshair" : "default" }}
        onWheel={handleWheel}
        onClick={handleStageClick}
        onTap={handleStageClick}
        onDragEnd={(e) => {
          if (e.target === stageRef.current) {
            const pos = { x: e.target.x(), y: e.target.y() };
            stagePosRef.current = pos;
            setStagePos(pos);
          }
        }}
      >
        <Layer listening={false}>
          <DotGrid stagePos={stagePos} stageScale={stageScale} stageSize={stageSize} />
        </Layer>
        <Layer>
          {visibleItems.map((item) => {
            const isSelected = selectedId === item.id;
            const handlers = getItemHandlers(item);

            if (item.type === "text") {
              return (
                <CanvasText
                  key={item.id}
                  item={item}
                  isSelected={isSelected}
                  onSelect={handlers.select}
                  onUpdate={handlers.update}
                  onContextMenu={handlers.context}
                  stageRef={stageRef}
                  stageScale={stageScale}
                  stagePos={stagePos}
                />
              );
            }
            if (["rect", "circle", "line", "arrow"].includes(item.type)) {
              return <CanvasShape key={item.id} item={item} isSelected={isSelected} onSelect={handlers.select} onUpdate={handlers.update} onContextMenu={handlers.context} />;
            }
            return <CanvasImage key={item.id} item={item} isSelected={isSelected} onSelect={handlers.select} onUpdate={handlers.update} onContextMenu={handlers.context} />;
          })}
        </Layer>
      </Stage>

      {/* Dedicated shapes area — always visible toolbar */}
      <ShapesToolbar onInsert={handleInsertShape} />
      <ShapesToolbarMobile onInsert={handleInsertShape} offsetTop={showMobileSearch} />

      {/* Minimap */}
      <CanvasMinimap items={items} stagePos={stagePos} stageScale={stageScale} stageSize={stageSize} />

      {/* Mobile zoom controls — responsive fallback for top bar */}
      <div className="absolute bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-3 z-20 flex items-center gap-1 rounded-full border border-border bg-card/95 p-1 shadow-lg backdrop-blur-xl md:hidden">
        <button onClick={zoomOut} aria-label="Zoom out" className="flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"><ZoomOut className="h-4 w-4" /></button>
        <span className="min-w-[3.5ch] text-center font-mono text-xs tabular-nums text-muted-foreground">{Math.round(stageScale * 100)}%</span>
        <button onClick={zoomIn} aria-label="Zoom in" className="flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"><ZoomIn className="h-4 w-4" /></button>
      </div>

      {/* Inspector — lazy, suspense keeps canvas 60fps */}
      {selectedForInspector && (
        <Suspense fallback={null}>
          <InspectorPanel
            item={selectedForInspector}
            onClose={() => setShowInspector(false)}
            onUpdate={(u) => updateItem.mutate({ id: selectedForInspector.id, ...u } as any)}
            onPreviewUpdate={(u) => previewItem({ id: selectedForInspector.id, ...u } as any)}
            onDuplicate={() => handleContextDuplicate(selectedForInspector.id)}
            onDelete={() => handleContextDelete(selectedForInspector.id)}
            onBringToFront={() => handleContextBringToFront(selectedForInspector.id)}
            onSendToBack={() => handleContextSendToBack(selectedForInspector.id)}
            onCreateShapeWithColor={handleCreateShapeWithColor}
          />
        </Suspense>
      )}

      <CanvasContextMenu
        menu={contextMenu}
        onClose={() => setContextMenu((m) => ({ ...m, visible: false }))}
        onDuplicate={handleContextDuplicate}
        onDownload={handleContextDownload}
        onBringToFront={handleContextBringToFront}
        onSendToBack={handleContextSendToBack}
        onDelete={handleContextDelete}
      />

      <FloatingDock
        tool={tool}
        onToolChange={setTool}
        onUpload={() => fileInputRef.current?.click()}
        selectedId={selectedId}
        selectedType={selectedId ? (itemsById.get(selectedId)?.type ?? null) : null}
        onDelete={() => selectedId && deleteItem.mutate(selectedId)}
        onDownload={() => {
          if (!selectedId) return;
          const item = itemsById.get(selectedId);
          if (!item?.image_url) return;
          const a = document.createElement("a");
          a.href = item.image_url;
          a.download = `image-${item.id.slice(0, 8)}.${(item.image_url.split(".").pop()?.split("?")[0] || "png")}`;
          a.target = "_blank";
          a.rel = "noopener";
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
        }}
        onAiGenerate={() => setShowAiGenerate(true)}
      />

      {showAiGenerate && (
        <Suspense fallback={null}>
          <AiPromptOverlay
            boardId={board.id}
            onGenerated={(imageUrl) => {
              const img = new window.Image();
              img.onload = () => {
                const maxDim = 400;
                const ratio = Math.min(maxDim / img.width, maxDim / img.height, 1);
                const baseX = (-stagePosRef.current.x + stageSize.width / 2) / stageScaleRef.current;
                const baseY = (-stagePosRef.current.y + stageSize.height / 2) / stageScaleRef.current;
                addItem.mutate({ image_url: imageUrl, width: img.width * ratio, height: img.height * ratio, x: baseX - (img.width * ratio) / 2, y: baseY - (img.height * ratio) / 2 });
              };
              img.onerror = () => {
                const baseX = (-stagePosRef.current.x + stageSize.width / 2) / stageScaleRef.current;
                const baseY = (-stagePosRef.current.y + stageSize.height / 2) / stageScaleRef.current;
                addItem.mutate({ image_url: imageUrl, width: 300, height: 300, x: baseX - 150, y: baseY - 150 });
              };
              img.src = imageUrl;
            }}
            onClose={() => setShowAiGenerate(false)}
          />
        </Suspense>
      )}

      {/* Filter empty — when search yields no matches */}
      {items.length > 0 && filteredItems.length === 0 && deferredSearch.trim().length >= 2 && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-4 pt-20 sm:pt-4">
          <div className="pointer-events-auto w-full max-w-[320px] rounded-2xl border border-border bg-card/95 p-5 text-center shadow-xl backdrop-blur-md sm:max-w-sm">
            <p className="text-sm font-semibold text-foreground">No matches for “{deferredSearch.trim()}”</p>
            <p className="mt-1.5 text-xs text-muted-foreground">{filteredItems.length} of {items.length} shown • try a different term</p>
            <button onClick={() => setCanvasSearch("")} className="mt-4 inline-flex min-h-10 items-center justify-center rounded-full bg-primary px-5 text-xs font-medium text-primary-foreground hover:bg-primary/90">Clear filter</button>
          </div>
        </div>
      )}

      {/* Empty state — responsive, avoids toolbar overlap on mobile */}
      {items.length === 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4 pt-20 sm:pt-4">
          <div className="pointer-events-auto w-full max-w-[320px] rounded-2xl border border-dashed border-border bg-card/90 p-5 text-center shadow-lg backdrop-blur-md sm:max-w-sm sm:p-6">
            <p className="text-sm font-semibold text-foreground">This board is empty</p>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">Drop images anywhere, add shapes or text, or use Upload in the dock. Drag to pan • pinch or scroll to zoom.</p>
            <div className="mt-4 flex flex-col justify-center gap-2 sm:flex-row">
              <button onClick={() => fileInputRef.current?.click()} className="inline-flex min-h-11 items-center justify-center rounded-full bg-primary px-4 text-xs font-medium text-primary-foreground hover:bg-primary/90">Upload image</button>
              <button onClick={() => setTool("text")} className="inline-flex min-h-11 items-center justify-center rounded-full border border-border bg-card px-4 text-xs font-medium hover:bg-muted">Add text</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
