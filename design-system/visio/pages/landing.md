# Page Override — Landing (`src/routes/index.tsx`)

Overrides `MASTER.md` for the public landing only. All other pages follow MASTER.

**Job:** Arrest attention in 2s — show the canvas is real and draggable, not a screenshot. Convert to Signup.

**Layout:** Full-screen Konva Stage (`useDeferredValue` 60fps) + center Card `max-w-md backdrop-blur-md bg-card/90 border-border/50 shadow-xl` `src/routes/index.tsx:129`. No feature grid below — canvas is the feature.

**Content:**
- Wordmark `Visio` `text-[clamp(2.75rem,8vw,5.5rem)] tracking-tighter` + subtitle `Albert Sans 15px / 18px` + 2 CTAs (`Get Started` primary violet, `Sign in` ghost).
- 13 demo images `DEMO_IMAGES` scattered around edges leaving centre clear (`x -742..926, y -749..434`). Keep positions; add subtle rotation `-3..3deg` for physical desk feel.

**Motion:**
- Images stagger `opacity 0→1 scale 0.92→1 y 16→0 duration 0.4 stagger 0.06 ease back.out(1.4)` from centre outward; Card `fade 0.5 100ms delay`.
- `prefers-reduced-motion: reduce` → no stagger, render final positions instantly.

**A11y:**
- Stage `draggable` + wheel zoom `0.8–2` (`handleWheel: scaleBy 1.08`). Provide `Move` buttons and keyboard hints visible on focus.
- Card `pointer-events-auto`; background Stage `pointer-events-none` overlay does not trap tab.

**Anti-pattern in this page:** Do not add warm cream `#F4F1EA` + terracotta or acid-green on black defaults — keep warm paper `oklch(0.986 0.006 85)`.
