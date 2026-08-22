# Design System Master File

> **LOGIC:** When building a specific page, first check `design-system/visio/pages/[page-name].md`.
> If that file exists, its rules **override** this Master file.
> If not, strictly follow the rules below.

---

**Project:** Visio — Visual mood boards (spatial canvas)
**Generated:** 2026-08-21 23:03:19 — curated from `ui-ux-pro-max` Soft UI Evolution + Drawing Canvas research, aligned to existing codebase
**Category:** Creative Tool / Canvas Workspace (hybrid: Drawing & Sketching Canvas + Collaboration)
**Design Dials:** Variance 4/10 (Balanced — distinctive studio desk, not generic SaaS) | Motion 4/10 (Standard, orchestrated) | Density 5/10 (Standard: dashboard 16-64px, canvas 24-96px)
**Stack:** React 19 + TanStack Start + Vite + Tailwind 4 + Konva + Radix + Supabase

---

## Global Rules — Visio Studio Desk Identity

**Vision:** Visio is a physical studio desk, not a SaaS grid. Warm paper, subtle depth, violet wayfinding. The canvas itself is the product — everything else is quiet chrome that never competes with user imagery.

### Color Palette — Warm Paper + Violet Accent (PRESERVE existing tokens)

Existing tokens in `src/styles.css:52` are canonical. This system documents them, not replaces them.

| Role | Hex (approx) | oklch Token | CSS Variable | Usage |
|------|--------------|-------------|--------------|-------|
| Background | `#FBF9F4` | `oklch(0.986 0.006 85)` | `--background` | Canvas paper — warm, not flat gray |
| Foreground | `#252525` | `oklch(0.145 0 0)` | `--foreground` | Near-black, not pure #000 |
| Card | `#FFFFFF` | `oklch(1 0 0)` | `--card` | Boards, panels |
| Muted | `#F5F3F0` | `oklch(0.965 0.008 85)` | `--muted` | Secondary surfaces |
| Muted Foreground | `#6B6560` | `oklch(0.52 0.01 85)` | `--muted-foreground` | Secondary text 4.5:1 min |
| Accent / Primary Action | `#5B5BD6` | `oklch(0.55 0.22 264)` | `--accent` / `--ring` | Violet — distinctive, keep saturated |
| Accent Dark | `#7C6CF0` | `oklch(0.62 0.19 264)` | `--accent` (.dark) | Dark mode violet |
| Border | `#E8E0D8` | `oklch(0.92 0.008 85)` | `--border` | Warm, not #E2E8F0 cold |
| Canvas Dot | `#D9D2C8` | `oklch(0.86 0.01 85)` | `--canvas-dot` | Dot grid — light `0.35` in dark |
| Destructive | `#E11D48` | `oklch(0.577 0.245 27.325)` | `--destructive` | |

**Derived from searches:** `soft-ui-evolution` (indigo/green) reinterpreted → keep Visio violet `264deg` as primary wayfinding, not indigo `#6366F1`. Flat Design teal/orange rejected — too SaaS. Brutalism `#EC4899` rejected — anti-studio.

**Rules:**
- Violet only for wayfinding: selection ring, focus ring, transformer `CanvasWorkspace.tsx:267`, primary CTA. Never for large fills.
- Warm neutrals for chrome; let user images provide color. No competing brand gradients.
- Contrast 4.5:1 enforced: `muted-foreground` on `background` passes; `foreground` on `card` passes. Dark mode keeps violet lightness 0.62 to retain contrast.
- No new palette without replacing tokens in `src/styles.css`.

### Typography — Albert Sans + JetBrains Mono (KEEP, elevate display)

Current `src/routes/__root.tsx:59`: `Albert Sans 400/500/600/700 + JetBrains Mono 400/500`. KEEP — friendly geometric sans with studio character; monospace for metadata (counts, zoom %).

| Role | Font | Weight | Usage |
|------|------|--------|-------|
| Display / Board Title | `Albert Sans` | 600-700, `tracking-tight` (-0.02em) | `Visio` wordmark `clamp(2.75rem,8vw,5.5rem)` `src/routes/index.tsx:131` |
| Body / UI | `Albert Sans` | 400-500, `leading-relaxed` 1.5 | Card titles, notes |
| Mono / Data | `JetBrains Mono` | 400-500 | Item counts `dashboard.tsx:461`, zoom `%` `CanvasWorkspace.tsx:702` |
| (Optional) Editorial accent | `Instrument Serif` or `Fraunces` (if display needs risk) | 400 italic | Hero pull-quote only — not body |

- Base `16px`, line-height `1.5`, max `65ch` for notes. No `<12px` body text (see `ux` guideline `color-contrast`).
- Do not mix Inter + Playfair Display from raw search — inconsistent (Inter poster + Playfair luxury is editorial, not studio tool). Keep Albert Sans system-wide.
- CSS import already in `__root.tsx:59` — do not duplicate.

### Spacing & Radius

| Token | Value | Usage |
|-------|-------|-------|
| `--radius` | `0.75rem` (`12px`) `src/styles.css:53` | Canonical radius |
| `--space-xs` | `4px` | Icon gaps |
| `--space-sm` | `8px` | Inline |
| `--space-md` | `16px` | Card padding |
| `--space-lg` | `24px` | Section padding |
| `--space-xl` | `32px` | Canvas dot size (`dashboard.tsx:155` `32px 32px`) |
| `--space-2xl` | `48px` | Section margins |
| `--space-3xl` | `64px` | Hero padding |

- Canvas density: spacious (`24-96px` scale) vs dashboard (`16-64px`). Keep `DotGrid.tsx` 32px grid — do not shrink.
- Shadows: soft, not neumorphism — `shadow-sm/md/lg/xl` in `styles.css` + Konva shadows `shadowBlur 12 / shadowOffsetY 4` `src/routes/index.tsx:232`.

### Style: Soft UI Evolution (adapted for canvas)

- **Keywords:** Evolved soft UI, better contrast, subtle depth, accessibility-focused, measured shadows, hybrid studio
- **Effects:** 200-300ms `ease` (no brutalist `0ms`), rounded `12-16px`, `backdrop-blur-md` on chrome (`bg-card/90`), `border-border/50` quiet dividers
- **Performance:** low cost | **a11y:** requires `color-contrast`, `focus-states`, `reduced-motion`

---

## Page Pattern — Canvas Workspace vs Landing

**Landing (`src/routes/index.tsx`): Interactive Product Demo per `products.csv` "Drawing & Sketching Canvas"**
- Sections: Hero (canvas with scattered 13 images `DEMO_IMAGES`) + Center Card (Visio wordmark + 2 CTAs) — **keep** but refine: scatter slight rotation, orchestrated entrance, no scroll storytelling needed. Card is not background — canvas is thesis.
- CTA placement: center + nav (minimal). Do not add feature grid that competes with canvas.

**Dashboard (`src/routes/_authenticated/dashboard.tsx`): Bento / Board Grid**
- Pattern: Sticky header (`dashboard.tsx:158` `backdrop-blur-md`) + board grid `grid-cols-1 sm:2 lg:3` + motion `framer-motion` stagger (`back.out(1.4)` 300-450ms)
- Empty state: centered `EmptyState` with `LayoutGrid` icon — keep spacious `py-32`.

**Canvas (`src/components/canvas/CanvasWorkspace.tsx`): Workspace Chrome**
- Chrome = floating: Top bar (`px-3 py-3` flex wrap), FloatingDock, ShapesToolbar, Minimap, Inspector. All `bg-card/90 backdrop-blur-md` quiet.
- Anti-pattern enforced: No cluttered interface, no hidden presence — live cursors/presence required per `remote-work` constraints `status-indicators`.

---

## Motion — Orchestrated, not Scattered

**Default:** `150-300ms ease`, `transform`/`opacity` only (never `width`/`height`). Respect `prefers-reduced-motion` — render final state, disable parallax/Konva drag easing.

- **Dashboard stagger:** `gsap.from('.grid-item', { opacity:0, scale:0.92, y:16, duration:0.4, stagger:{each:0.06, grid:'auto'}, ease:'back.out(1.4)' })` — or `framer-motion` equivalent already in `dashboard.tsx:372` `delay Math.min(index*0.04,0.2)`. Combine `from:'center'` for bento.
- **Landing canvas:** images `initial opacity 0 scale 0.96` stagger `0.06`; Card `backdrop-blur-md shadow-xl`. Do not `back.out` dense tables.
- **Canvas feedback:** selection `Transformer` instant, pan/zoom `useDeferredValue` 60fps `src/routes/index.tsx:74` — defer Top bar counts, not stage itself (`CanvasWorkspace.tsx:46` transient refs).

---

## Component Specs — Aligned to `src/components/ui/*` (shadcn)

### Buttons
```css
.btn-primary { background: oklch(0.55 0.22 264); color: oklch(0.985 0 0); padding: 10px 24px; border-radius: 9999px; font-weight:600; transition: background 200ms ease; }
.btn-ghost { background: transparent; border: 1px solid oklch(0.92 0.008 85); }
```
- Use `src/components/ui/button.tsx:36` variants. No `0px` brutalist corners — keep `rounded-xl`/`rounded-full`.

### Cards (Board)
```css
.board-card { background: var(--card); border:1px solid var(--border); border-radius:12px; overflow:hidden; transition: border-color 200ms, box-shadow 200ms; }
.board-card:hover { border-color: oklch(0.55 0.22 264 / 0.3); box-shadow: 0 4px 6px rgba(0,0,0,0.1); }
```
- Thumbnail `aspect-[4/3] object-cover` `loading="lazy" decoding="async"` `dashboard.tsx:386`.

### Inputs
- Focus ring: `focus:ring-2 focus:ring-ring/20 border-ring` `dashboard.tsx:175`. No `0px` brutalist inputs.

---

## Anti-Patterns (Do NOT Use)

- ❌ Brutalist `0px` corners / instant `0ms` transitions — breaks studio softness
- ❌ Flat Design cold `#E2E8F0` borders — use warm `oklch(0.92 0.008 85)`
- ❌ Emojis as icons — use `lucide-react` SVG only (direct imports, not barrel where possible)
- ❌ Missing `cursor-pointer`, missing `prefers-reduced-motion`, icon-only button without `aria-label`
- ❌ Drag-only interaction — must provide `Move up/down` + keyboard alternative per `ux: dragging-alternative` (`CanvasWorkspace.tsx:786` needs buttons, dashboard has `GripVertical`)
- ❌ Layout-shifting hovers (`scale` that reflows) — use `transform: translateY` + shadow
- ❌ Text in fixed `height` boxes — use `height:auto line-height:1.5` for notes

---

## Pre-Delivery Checklist (from `references/pro-rules.md` + `ux` CSV)

- [ ] No emoji icons; consistent `lucide-react` SVGs
- [ ] All touch targets ≥44×44px, gap ≥8px (`FloatingDock`, mobile zoom `CanvasWorkspace.tsx:833`)
- [ ] `cursor-pointer` on clickable, `hover` 150-300ms, `focus-visible:ring-2` visible
- [ ] Contrast 4.5:1 (7:1 for `foreground` on `background` — already 15:1)
- [ ] `prefers-reduced-motion` respected (skip Konva/GSAP)
- [ ] Focus not obscured by sticky header / dock (`focus-not-obscured`)
- [ ] Keyboard: `Space` pan, `Delete` delete, `Cmd+Z` undo, `Esc` clear selection — plus button alternatives
- [ ] Responsive: 375, 768, 1024, 1440 — no horizontal scroll, viewport meta present `src/routes/__root.tsx:42`
- [ ] `WebP/AVIF` where possible, `loading="lazy"`, reserve space (CLS <0.1) for thumbnails
- [ ] No content behind fixed nav; safe-area `env(safe-area-inset-top)` respected `CanvasWorkspace.tsx:641`
