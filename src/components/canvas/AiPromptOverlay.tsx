import { useState, useRef, useEffect, useCallback } from "react";
import { Wand2, Loader2, X, AlertCircle, RotateCcw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { generateImageFn } from "@/utils/generate-image.functions";
import { toast } from "sonner";

interface Props {
  boardId: string;
  onGenerated: (imageUrl: string) => void;
  onClose: () => void;
}

// No Edge Function is deployed — this app uses the TanStack Start ServerFn
// `generateImageFn` (src/utils/generate-image.functions.ts) as the sole backend.
// Pollinations fallback and board-ownership checks live there.

export function AiPromptOverlay({ boardId, onGenerated, onClose }: Props) {
  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [used, setUsed] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const trimmed = prompt.trim();
  const remaining = used !== null ? Math.max(0, 3 - used) : null;
  const atLimit = remaining === 0;
  const canGenerate = trimmed.length > 0 && !loading && !atLimit;

  useEffect(() => {
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, []);

  // Fetch strict quota: 3 generations per user lifetime
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: sess } = await supabase.auth.getSession();
      const uid = sess.session?.user?.id;
      if (!uid) {
        if (!cancelled) setUsed(0);
        return;
      }
      const { count, error: cntErr } = await supabase
        .from("ai_generations")
        .select("id", { count: "exact", head: true })
        .eq("user_id", uid);
      if (cancelled) return;
      if (!cntErr) setUsed(count ?? 0);
      else {
        // Table not yet migrated? Treat as 0 and warn
        console.warn("[AiPromptOverlay] quota fetch failed:", cntErr.message);
        setUsed(0);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        // Abort any in-flight request
        abortRef.current?.abort();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (!panelRef.current) return;
      if (!panelRef.current.contains(e.target as Node)) {
        const target = e.target as HTMLElement;
        if (target.closest("[data-ai-generate-trigger]")) return;
        onClose();
      }
    };
    const t = setTimeout(() => document.addEventListener("mousedown", onPointerDown), 150);
    return () => {
      clearTimeout(t);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [onClose]);

  const handleGenerate = useCallback(async () => {
    if (!trimmed || loading || atLimit) return;
    if (atLimit) {
      setError("Generation limit reached (3/3). You have used all your AI generations.");
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError(null);

    const isAborted = () => controller.signal.aborted;

    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token ?? null;
      if (!token) throw new Error("Please sign in to generate images");

      const result = await generateImageFn({
        data: { prompt: trimmed, boardId },
        headers: { Authorization: `Bearer ${token}` },
      });

      if (isAborted()) return;
      if (result?.image_url) {
        setUsed((u) => (u !== null ? Math.min(3, u + 1) : u));
        onGenerated(result.image_url);
        toast.success("Image generated!");
        onClose();
        return;
      }
      throw new Error("No image returned");
    } catch (e: unknown) {
      if (isAborted()) return;
      const raw = e instanceof Error ? e.message : String(e);
      // Map known server messages to user-friendly copy
      const isAuth = raw.includes("Unauthorized") || raw.includes("sign in") || raw.includes("No authorization") || raw.includes("No token");
      const isConfig = raw.includes("AI service not configured") || raw.includes("CLOUDFLARE") || raw.includes("quota table not setup");
      const isBoard = raw.includes("Board not found") || raw.includes("Invalid boardId") || raw.includes("access denied");
      const isAbort = raw.toLowerCase().includes("abort") || raw.toLowerCase().includes("timed out");

      let friendly = raw;
      if (raw.includes("Generation limit reached") || raw.includes("limit reached")) {
        friendly = "Generation limit reached (3/3). You have used all your AI generations.";
        setUsed(3);
      } else if (raw.includes("quota table not setup") || raw.includes("ai_generations")) {
        friendly = "Quota table missing. Run supabase/migrations/0002_ai_generation_limit.sql in Supabase SQL Editor, then reload.";
      } else if (isAuth) friendly = "Please sign in again to generate images";
      else if (isConfig) friendly = "AI not configured. Set CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_API_TOKEN in .env/.dev.vars (Pollinations needs no key).";
      else if (isBoard) friendly = raw; // already clear
      else if (isAbort) friendly = "Request timed out. Please try again.";
      else if (raw.includes("Rate limit")) friendly = raw;
      else if (raw.includes("credits")) friendly = raw;

      setError(friendly);
      toast.error(friendly);
      console.error("[AiPromptOverlay] generate failed:", e);
    } finally {
      abortRef.current = null;
      if (!isAborted()) setLoading(false);
    }
  }, [trimmed, loading, boardId, onGenerated, onClose, atLimit]);

  const handleRetry = useCallback(() => {
    setRetryCount((c) => c + 1);
    setError(null);
    // focus input
    requestAnimationFrame(() => inputRef.current?.focus());
    handleGenerate();
  }, [handleGenerate]);

  const showError = !!error;
  const isNetworkError = error?.toLowerCase().includes("network") || error?.toLowerCase().includes("fetch") || error?.toLowerCase().includes("timed out");

  return (
    <div
      className="fixed inset-x-0 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-30 flex justify-center px-3 pointer-events-none sm:bottom-20 sm:px-4"
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-generate-title"
        aria-describedby={error ? "ai-generate-error" : "ai-generate-hint"}
        className="pointer-events-auto flex w-full max-w-[672px] flex-col gap-2 rounded-[1.25rem] border border-border bg-card/95 p-2 shadow-2xl backdrop-blur-xl animate-in fade-in slide-in-from-bottom-2 sm:p-2.5"
      >
        <h2 id="ai-generate-title" className="sr-only">Generate image with AI</h2>
        <div className="flex items-center gap-2 sm:gap-3">
          <div className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-full bg-muted/60 px-3 py-1.5 ring-1 ring-transparent transition-colors focus-within:bg-muted focus-within:ring-ring/20 sm:min-h-11 sm:px-3.5 sm:py-2">
            <Wand2 className="h-4 w-4 shrink-0 text-primary" aria-hidden />
            <label htmlFor="ai-generate-input" className="sr-only">
              Image prompt
            </label>
            <input
              id="ai-generate-input"
              ref={inputRef}
              value={prompt}
              onChange={(e) => {
                setPrompt(e.target.value);
                if (error) setError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  if (canGenerate) handleGenerate();
                }
                e.stopPropagation();
              }}
              placeholder={atLimit ? "Generation limit reached (3/3)" : "Describe the image you want to generate…"}
              disabled={loading || atLimit}
              aria-label="Describe the image you want to generate"
              aria-invalid={!!error}
              aria-describedby={error ? "ai-generate-error" : "ai-generate-hint"}
              autoComplete="off"
              className="h-7 min-w-0 flex-1 bg-transparent text-[14px] leading-none text-foreground placeholder:text-muted-foreground outline-none disabled:opacity-60 sm:h-8 sm:text-[15px]"
            />
            {prompt.length > 0 && !loading && (
              <span className="hidden shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground sm:inline" aria-hidden>
                {prompt.length}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={handleGenerate}
            disabled={!canGenerate}
            aria-label={atLimit ? "Limit reached" : loading ? "Generating image" : "Generate image"}
            aria-busy={loading}
            title={atLimit ? "Generation limit reached (3/3)" : undefined}
            className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-full bg-primary px-4 text-[13px] font-semibold tracking-tight text-primary-foreground shadow-sm transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:h-11 sm:px-5 sm:text-sm"
          >
            {atLimit ? (
              "Limit reached"
            ) : loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                <span className="hidden sm:inline">Generating…</span>
                <span className="sm:hidden" aria-live="polite">
                  …
                </span>
              </>
            ) : (
              "Generate"
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              abortRef.current?.abort();
              onClose();
            }}
            disabled={loading && !isNetworkError} // allow cancel while loading unless we want to block
            aria-label="Close generate panel"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 sm:h-11 sm:w-11"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>

        <div className="flex min-h-[22px] items-center justify-between gap-3 px-1">
          {atLimit && !showError ? (
            <div className="flex flex-1 items-center gap-2">
              <AlertCircle className="h-3.5 w-3.5 shrink-0 text-destructive" aria-hidden />
              <p className="flex-1 text-xs font-medium leading-tight text-destructive">
                Generation limit reached (3/3). You have used all your AI generations.
              </p>
              <span className="shrink-0 rounded-full bg-muted px-2 py-1 font-mono text-[10px] tabular-nums text-muted-foreground">
                3/3 used
              </span>
            </div>
          ) : showError ? (
            <div className="flex flex-1 items-center gap-2">
              <AlertCircle className="h-3.5 w-3.5 shrink-0 text-destructive" aria-hidden />
              <p id="ai-generate-error" role="alert" aria-live="polite" className="flex-1 text-xs font-medium leading-tight text-destructive">
                {error}
                {retryCount > 0 && <span className="ml-1 font-mono text-[10px] opacity-70">({retryCount})</span>}
              </p>
              {!error?.includes("limit reached") && (
                <button
                  type="button"
                  onClick={handleRetry}
                  disabled={loading}
                  className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full bg-destructive px-2.5 text-xs font-medium text-destructive-foreground hover:bg-destructive/90 disabled:opacity-50 sm:h-7"
                >
                  <RotateCcw className="h-3 w-3" /> Retry
                </button>
              )}
            </div>
          ) : (
            <>
              <p id="ai-generate-hint" className="hidden text-[11px] leading-none text-muted-foreground sm:block">
                Press <kbd className="rounded bg-muted px-1 py-0.5 font-mono text-[10px]">Enter</kbd> to generate • <kbd className="rounded bg-muted px-1 py-0.5 font-mono text-[10px]">Esc</kbd> to close
              </p>
              <span className="ml-auto hidden items-center gap-2 text-[11px] text-muted-foreground sm:inline-flex" aria-hidden>
                {remaining !== null && (
                  <span className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${atLimit ? "bg-destructive text-destructive-foreground" : remaining === 1 ? "bg-amber-500 text-white" : "bg-muted text-muted-foreground"}`}>
                    {used ?? 0}/3 used
                  </span>
                )}
                <span>{loading ? "This can take up to 30 seconds" : "AI generation"}</span>
              </span>
              {/* Mobile helper — show only when not error */}
              <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground sm:hidden" aria-hidden>
                {remaining !== null && (
                  <span className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${atLimit ? "bg-destructive text-destructive-foreground" : "bg-muted"}`}>
                    {used ?? 0}/3
                  </span>
                )}
                <span>{loading ? "Generating…" : atLimit ? "Limit 3/3" : "Enter to generate"}</span>
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
