import { useState, useEffect, useRef, useSyncExternalStore } from "react";

type CrossOrigin = "anonymous" | "use-credentials" | "";

// js-cache-function-results: Module-level LRU cache for decoded images
// Prevents re-decoding same signed URL across many CanvasImage mounts
// Includes TTL for signed URLs (Supabase 1h expiry → evict after 50m)
const SIGNED_TTL_MS = 50 * 60 * 1000;
const imageCache = new Map<string, { img: HTMLImageElement; at: number }>();
const pendingCache = new Map<string, Promise<HTMLImageElement>>();
const MAX_CACHE = 80;

function isSignedUrl(url: string): boolean {
  return url.includes("token=") || url.includes("signature=") || url.includes("Expires=");
}

function getCached(url: string): HTMLImageElement | undefined {
  const entry = imageCache.get(url);
  if (!entry) return undefined;
  if (isSignedUrl(url) && Date.now() - entry.at > SIGNED_TTL_MS) {
    imageCache.delete(url);
    return undefined;
  }
  return entry.img;
}

function setCached(url: string, img: HTMLImageElement) {
  if (imageCache.size >= MAX_CACHE) {
    const first = imageCache.keys().next().value;
    if (first) imageCache.delete(first);
  }
  imageCache.set(url, { img, at: Date.now() });
}

export function clearExpiredImageCache() {
  const now = Date.now();
  for (const [k, v] of imageCache.entries()) {
    if (isSignedUrl(k) && now - v.at > SIGNED_TTL_MS) imageCache.delete(k);
  }
}

if (typeof window !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") clearExpiredImageCache();
  });
}

type Status = "loading" | "loaded" | "failed";

export default function useImage(
  url: string,
  crossOrigin?: CrossOrigin
): [HTMLImageElement | undefined, Status] {
  const [image, setImage] = useState<HTMLImageElement | undefined>(() => getCached(url));
  const [status, setStatus] = useState<Status>(() => (getCached(url) ? "loaded" : url ? "loading" : "failed"));
  const imageRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (!url) {
      setImage(undefined);
      setStatus("failed");
      return;
    }

    const cached = getCached(url);
    if (cached) {
      setImage(cached);
      setStatus("loaded");
      return;
    }

    let cancelled = false;
    const img = new window.Image();
    imageRef.current = img;

    if (crossOrigin) img.crossOrigin = crossOrigin;

    // Reuse pending promise if same URL is loading elsewhere (async-parallel dedup)
    let loader = pendingCache.get(url);
    if (!loader) {
      loader = new Promise<HTMLImageElement>((resolve, reject) => {
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error("Failed to load image"));
        img.src = url;
      });
      pendingCache.set(url, loader);
    } else {
      // Attach to existing pending — update src not needed
      img.src = url;
    }

    loader
      .then((loaded) => {
        if (cancelled) return;
        setCached(url, loaded);
        setImage(loaded);
        setStatus("loaded");
      })
      .catch(() => {
        if (cancelled) return;
        setImage(undefined);
        setStatus("failed");
      })
      .finally(() => pendingCache.delete(url));

    return () => {
      cancelled = true;
      img.onload = null;
      img.onerror = null;
      imageRef.current = null;
    };
  }, [url, crossOrigin]);

  return [image, status];
}

// Export cache utilities for preloading on hover (bundle-preload)
export function preloadImage(url: string) {
  if (!url || getCached(url) || pendingCache.has(url)) return;
  const img = new window.Image();
  img.crossOrigin = "anonymous";
  const p = new Promise<HTMLImageElement>((resolve, reject) => {
    img.onload = () => {
      setCached(url, img);
      resolve(img);
    };
    img.onerror = reject;
    img.src = url;
  });
  pendingCache.set(url, p);
  p.catch(() => pendingCache.delete(url));
}
