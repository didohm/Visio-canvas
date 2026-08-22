/**
 * Robust palette extraction that actually works end-to-end:
 * - Loads image via HTMLImageElement with crossOrigin="anonymous"
 * - Falls back to fetch+blob if CORS blocks direct load
 * - Draws downscaled to offscreen canvas, samples pixels
 * - Quantizes + frequency sort to find dominant colors
 * - Returns hex strings, never throws
 */

export function rgbToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

function quantizeChannel(v: number, levels = 17): number {
  // levels 17 => step ~15 (255/17)
  return Math.round(v / levels) * levels;
}

async function loadImageElement(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Image load failed"));
    img.src = url;
  });
}

async function loadViaFetch(url: string): Promise<HTMLImageElement> {
  const res = await fetch(url, { mode: "cors" });
  if (!res.ok) throw new Error(`Fetch failed ${res.status}`);
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await loadImageElement(objectUrl);
    return img;
  } finally {
    // revoke after a tick to allow draw
    setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
  }
}

export async function extractPaletteFromUrl(
  imageUrl: string | null,
  count = 5,
  signal?: AbortSignal
): Promise<{ colors: string[]; error?: string }> {
  if (!imageUrl) return { colors: [] };
  if (signal?.aborted) return { colors: [] };

  let img: HTMLImageElement | null = null;
  let lastError: string | undefined;

  // Try direct, then fetch fallback — covers private signed URLs that need no auth but may have strict CORS
  for (const loader of [() => loadImageElement(imageUrl), () => loadViaFetch(imageUrl)]) {
    if (signal?.aborted) break;
    try {
      img = await loader();
      break;
    } catch (e: any) {
      lastError = e?.message ?? String(e);
    }
  }

  if (!img) return { colors: [], error: lastError ?? "Unable to load image" };
  if (signal?.aborted) return { colors: [] };

  try {
    // Downscale for speed — 80x80 is enough for dominant colors
    const w = 80;
    const h = Math.max(1, Math.round((img.naturalHeight / img.naturalWidth) * w)) || w;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return { colors: [], error: "Canvas unsupported" };

    ctx.drawImage(img, 0, 0, w, h);

    let data: Uint8ClampedArray;
    try {
      data = ctx.getImageData(0, 0, w, h).data;
    } catch (e: any) {
      // Tainted canvas — CORS blocked
      return { colors: [], error: e?.message?.includes("cross-origin") ? "CORS blocked — image not extractable" : "Canvas read blocked" };
    }

    // Collect quantized colors, ignore transparent / near-white extremes if too common
    // js-index-maps: integer key (r<<16|g<<8|b) beats string concat in hot loop
    const freq = new Map<number, { count: number; r: number; g: number; b: number }>();

    // Sample every 4th pixel for speed (still ~400 samples)
    for (let i = 0; i < data.length; i += 4 * 4) {
      const a = data[i + 3];
      if (a < 125) continue; // skip transparent
      const r = quantizeChannel(data[i]);
      const g = quantizeChannel(data[i + 1]);
      const b = quantizeChannel(data[i + 2]);
      const key = (r << 16) | (g << 8) | b;
      const existing = freq.get(key);
      if (existing) existing.count++;
      else freq.set(key, { count: 1, r, g, b });
    }

    if (freq.size === 0) return { colors: [], error: "No opaque pixels" };

    const sorted = [...freq.values()].sort((a, b) => b.count - a.count);

    // Deduplicate very similar colors — squared distance, no Math.sqrt in loop
    const MIN_DIST_SQ = 30 * 30;
    const picked: typeof sorted = [];
    for (const c of sorted) {
      let tooClose = false;
      for (const p of picked) {
        const dr = c.r - p.r, dg = c.g - p.g, db = c.b - p.b;
        if (dr * dr + dg * dg + db * db < MIN_DIST_SQ) { tooClose = true; break; }
      }
      if (!tooClose) picked.push(c);
      if (picked.length >= count) break;
    }

    // Fallback: if dedup removed too many, fill from sorted
    if (picked.length < count) {
      for (const c of sorted) {
        if (picked.length >= count) break;
        if (!picked.includes(c)) picked.push(c);
      }
    }

    const colors = picked.slice(0, count).map((c) => rgbToHex(c.r, c.g, c.b));
    return { colors };
  } catch (e: any) {
    return { colors: [], error: e?.message ?? "Extraction failed" };
  }
}

// Quick synchronous helper for preset swatches
export const PRESET_SWATCHES = ["#5B5BD6", "#EC4899", "#06B6D4", "#F59E0B", "#10B981", "#111827", "#FFFFFF", "#E5E7EB"];

// js-cache-function-results: module-level LRU survives Inspector unmounts, so
// re-selecting an image doesn't re-download + re-extract. Also dedupes in-flight
// extractions per URL (CORS fallback otherwise downloads the image twice).
const PALETTE_CACHE_MAX = 48;
const paletteCache = new Map<string, Promise<{ colors: string[]; error?: string }>>();
const inflightPalette = new Map<string, Promise<{ colors: string[]; error?: string }>>();

export function extractPaletteFromUrlCached(
  imageUrl: string | null,
  count = 5
): Promise<{ colors: string[]; error?: string }> {
  if (!imageUrl) return Promise.resolve({ colors: [] });

  const cacheKey = `${imageUrl}|${count}`;
  const cached = paletteCache.get(cacheKey);
  if (cached) {
    // refresh LRU order
    paletteCache.delete(cacheKey);
    paletteCache.set(cacheKey, cached);
    return cached;
  }

  const inflight = inflightPalette.get(cacheKey);
  if (inflight) return inflight;

  const promise = extractPaletteFromUrl(imageUrl, count)
    .then((result) => {
      paletteCache.set(cacheKey, Promise.resolve(result));
      if (paletteCache.size > PALETTE_CACHE_MAX) {
        // evict oldest insertion
        const oldest = paletteCache.keys().next().value;
        if (oldest !== undefined) paletteCache.delete(oldest);
      }
      return result;
    })
    .finally(() => {
      inflightPalette.delete(cacheKey);
    });

  inflightPalette.set(cacheKey, promise);
  return promise;
}
