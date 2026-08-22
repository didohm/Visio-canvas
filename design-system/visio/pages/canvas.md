# Page Override — Canvas Workspace (`src/components/canvas/CanvasWorkspace.tsx`)

Overrides `MASTER.md` for authenticated canvas only.

**Chrome density:** Spacious — `32px` dot grid, floating panels `bg-card/90 backdrop-blur-md border-border`. Top bar `flex-wrap gap-2 px-3 py-3` `pt-[max(0.75rem,env(safe-area-inset-top))]` (`:641`). No persistent sidebar — preserve centre.

**Controls:**
- Desktop: inline search (`Search` icon `left-3` + `startTransition` deferred), zoom pill (`ZoomIn/Out/Maximize2` rounded-full), Export.
- Mobile: search toggle `Search` → slide-down `rounded-2xl` bar (`:723`), bottom-left zoom pill `bottom-[calc(4.75rem+env(safe-area-inset-bottom))]` (`:833`). Min 44×44px, 8px gap.
- Shapes: `ShapesToolbar` always visible + `ShapesToolbarMobile` with `offsetTop` sync. FloatingDock for select/upload/text/delete/AI.

**Accessibility:**
- `role="application" aria-label="Board canvas … Drag to pan, pinch or scroll to zoom"` (`:612`) + off-screen `<ul class="sr-only">` list of items.
- Drag alternative required: toolbar already has buttons; add `Move up/down` beside `GripVertical` via Inspector for WCAG `dragging-alternative`.
- Focus ring: visible `focus-visible:ring-2 ring-ring` on all chrome; Transformer violet `oklch(0.55 0.22 264)` consistent with Accent.
- `Space` pan, `Delete` delete, `Cmd/Ctrl+Z` undo, `Cmd+C/V` clipboard, `Esc` clear (`:475` key handler) — document in `ShortcutsPanel.tsx`.

**Performance:**
- Transient refs for pan `stagePosRef/stageScaleRef` (`:44`) + `useDeferredValue` for search; viewport culling `pad 500` skip off-screen Konva nodes (`:158`). Keep `isDragging` opacity path.
- `KonvaImage` cache LRU 80 + TTL 50m for signed URLs (`src/hooks/use-konva-image.ts:8`).

**Empty / Filter states:** Centered `border-dashed` `bg-card/90` (`:924`) vs filter empty `rounded-2xl` (`:913`). Both `backdrop-blur-md`, CTA `rounded-full`.
