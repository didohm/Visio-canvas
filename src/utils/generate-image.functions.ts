import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Generate an image via Cloudflare Worker AI (primary) → Pollinations (fallback).
 *
 * Priority:
 *  1) Cloudflare Worker AI — requires CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_API_TOKEN
 *     (model default: @cf/black-forest-labs/flux-1-schnell, override via CLOUDFLARE_AI_MODEL)
 *  2) Pollinations — free, no API key required. Optional: set POLLINATIONS_API_KEY for
 *     higher rate limits (sent as Bearer token if present). Always available as fallback.
 *
 * SECURITY: Verifies board ownership *before* spending external quota and enforces
 * strict 3 generations per user lifetime via `ai_generations` table + DB trigger.
 * Uploads to private `board-images` bucket under `${boardId}/${uuid}.png` and returns
 * a 3600s signed URL.
 */
export const generateImageFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { prompt: string; boardId: string }) => {
    const prompt = typeof input.prompt === "string" ? input.prompt.trim() : "";
    const boardId = typeof input.boardId === "string" ? input.boardId.trim() : "";
    if (!prompt) throw new Error("Prompt is required");
    if (prompt.length > 2000) throw new Error("Prompt too long (max 2000 characters)");
    if (!boardId) throw new Error("boardId is required");
    if (!UUID_RE.test(boardId)) throw new Error("Invalid boardId");
    return { prompt, boardId };
  })
  .handler(async ({ data, context }) => {
    const { prompt, boardId } = data;
    const { supabase, userId } = context as { supabase: any; userId: string };

    // 0) Verify board ownership BEFORE spending external quota
    const { data: board, error: boardError } = await supabase
      .from("boards")
      .select("id")
      .eq("id", boardId)
      .eq("user_id", userId)
      .maybeSingle();
    if (boardError) {
      console.error("[generateImageFn] board check failed:", boardError);
      throw new Error("Failed to verify board ownership");
    }
    if (!board) throw new Error("Board not found or access denied");

    // 0b) Strict lifetime quota: 3 generations per user (DB trigger is final guard)
    const { count: genCount, error: countError } = await supabase
      .from("ai_generations")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId);
    if (countError) {
      const msg = (countError as any).message ?? String(countError);
      const code = (countError as any).code ?? "";
      if (msg.includes("does not exist") || msg.includes("ai_generations") || code === "42P01" || msg.includes("42P01")) {
        console.error("[generateImageFn] ai_generations table missing:", countError);
        throw new Error("AI quota table not setup. Please run supabase/migrations/0002_ai_generation_limit.sql in Supabase SQL Editor.");
      }
      console.error("[generateImageFn] generation count check failed:", countError);
      throw new Error("Failed to check generation limit");
    }
    if ((genCount ?? 0) >= 3) {
      throw new Error("Generation limit reached (3/3). You have used all your AI generations.");
    }

    let imageBytes: Uint8Array | null = null;
    let contentType = "image/png";
    let lastError: string | null = null;
    // Keep model for logging after success
    let usedModel: string | null = null;

    // 1) Try Cloudflare Worker AI (primary) → Pollinations (fallback)
    const CF_ACCOUNT_ID = process.env.CLOUDFLARE_ACCOUNT_ID;
    const CF_API_TOKEN =
      process.env.CLOUDFLARE_API_TOKEN ||
      process.env.CLOUDFLARE_WORKER_AI_TOKEN ||
      process.env.CF_API_TOKEN;
    const CF_MODEL = process.env.CLOUDFLARE_AI_MODEL || "@cf/black-forest-labs/flux-1-schnell";
    const POLLINATIONS_API_KEY = process.env.POLLINATIONS_API_KEY || process.env.POLLINATIONS_TOKEN;

    // --- 1a) Cloudflare Worker AI ---
    if (CF_ACCOUNT_ID && CF_API_TOKEN) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 45000);
        const cfUrl = `https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/ai/run/${CF_MODEL}`;
        // Flux / SD models accept {prompt, steps?}. Keep minimal for broad compatibility.
        const cfResp = await fetch(cfUrl, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${CF_API_TOKEN}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ prompt: prompt.slice(0, 900) }),
          signal: controller.signal,
        }).finally(() => clearTimeout(timeout));

        if (cfResp.ok) {
          const ct = cfResp.headers.get("content-type") || "";
          if (ct.startsWith("image/")) {
            contentType = ct;
            const buf = await cfResp.arrayBuffer();
            if (!buf.byteLength) throw new Error("Cloudflare AI returned empty image");
            imageBytes = new Uint8Array(buf);
            usedModel = CF_MODEL;
          } else {
            // Some models return JSON with base64 or array
            const text = await cfResp.text();
            try {
              const j: any = JSON.parse(text);
              // Cloudflare error envelope: {success:false, errors:[...]}
              if (j.success === false) {
                const errMsg = j.errors?.[0]?.message || j.errors?.[0] || text.slice(0, 500);
                throw new Error(`Cloudflare AI: ${errMsg}`);
              }
              // Try common image encodings: result is base64 string/byte array/data URL
              const result = j.result ?? j;
              let b64: string | null = null;
              if (typeof result === "string" && result.length > 100) b64 = result;
              else if (typeof result?.image === "string") b64 = result.image;
              else if (typeof result?.data === "string") b64 = result.data;
              // Check for JSON with {image_b64, etc.}
              if (b64) {
                const clean = b64.replace(/^data:image\/\w+;base64,/, "");
                const mm = b64.match(/^data:(image\/\w+);base64,/);
                if (mm) contentType = mm[1];
                imageBytes = new Uint8Array(Buffer.from(clean, "base64"));
                usedModel = CF_MODEL;
              } else if (Array.isArray(result)) {
                imageBytes = new Uint8Array(result);
                usedModel = CF_MODEL;
              } else {
                // Fallback: if JSON is actually binary-ish, throw
                throw new Error(`Cloudflare AI returned unexpected JSON: ${text.slice(0, 500)}`);
              }
            } catch (parseErr) {
              if (parseErr instanceof Error && parseErr.message.startsWith("Cloudflare AI")) throw parseErr;
              // If not JSON, maybe it was image bytes but content-type was json? Use raw bytes
              // Strictly for debugging
              throw new Error(`Cloudflare AI unexpected response (${ct}): ${text.slice(0, 500)}`);
            }
          }
        } else {
          const errText = await cfResp.text().catch(() => "");
          lastError = `Cloudflare AI ${cfResp.status}: ${errText.slice(0, 500)}`;
          console.error("[generateImageFn] Cloudflare AI error", cfResp.status, errText);

          if (cfResp.status === 429) throw new Error("Rate limit exceeded. Please try again shortly.");
          // Do not fallback silently on auth errors — surface clearly
          if (cfResp.status === 401 || cfResp.status === 403) {
            throw new Error(`Cloudflare AI auth failed (${cfResp.status}). Check CLOUDFLARE_API_TOKEN.`);
          }
          // Fall through to Pollinations
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (msg.includes("abort") || msg.includes("Abort")) throw new Error("AI generation timed out. Please try again.");
        if (msg.includes("Rate limit") || msg.includes("auth failed") || msg.includes("limit reached")) throw e;
        lastError = msg;
        console.error("[generateImageFn] Cloudflare AI failed, trying Pollinations fallback:", msg);
      }
    } else if (!imageBytes && !CF_ACCOUNT_ID && !CF_API_TOKEN) {
      lastError = "Cloudflare AI not configured";
      console.warn("[generateImageFn]", lastError, "- set CLOUDFLARE_ACCOUNT_ID+CLOUDFLARE_API_TOKEN");
    }

    // 2) Pollinations fallback — always available (free, no key required; optional POLLINATIONS_API_KEY for higher limits)
    if (!imageBytes) {
      console.warn("[generateImageFn] using Pollinations fallback", lastError ? `after: ${lastError}` : "");
      try {
        const seed = Math.floor(Math.random() * 1_000_000);
        const encoded = encodeURIComponent(prompt.slice(0, 800));
        // flux is high quality; nologo + enhance improves prompt adherence
        const url = `https://image.pollinations.ai/p/${encoded}?width=1024&height=1024&model=flux&seed=${seed}&nologo=true&enhance=true`;

        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 30000);
        const headers: Record<string, string> = { Accept: "image/*" };
        if (POLLINATIONS_API_KEY) headers.Authorization = `Bearer ${POLLINATIONS_API_KEY}`;
        const resp = await fetch(url, {
          headers,
          signal: controller.signal,
        }).finally(() => clearTimeout(timeout));

        if (!resp.ok) {
          const txt = await resp.text().catch(() => "");
          throw new Error(`Pollinations ${resp.status}: ${txt.slice(0, 200)}`);
        }

        const ct = resp.headers.get("content-type");
        if (ct?.startsWith("image/")) contentType = ct;
        const buf = await resp.arrayBuffer();
        if (!buf.byteLength) throw new Error("Pollinations returned empty image");
        imageBytes = new Uint8Array(buf);
        usedModel = "pollinations/flux";
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        console.error("[generateImageFn] Pollinations fallback failed:", msg);
        // Surface lastError + new error for debugging
        throw new Error(lastError ? `${lastError} | Pollinations failed: ${msg}` : msg);
      }
    }

    if (!imageBytes) throw new Error(lastError ?? "Failed to generate image");

    // 2b) Re-check quota before upload (race-safe: second request may have filled quota while we were generating)
    const { count: recheckCount, error: recheckError } = await supabase
      .from("ai_generations")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId);
    if (recheckError) {
      const m = (recheckError as any).message ?? String(recheckError);
      if (m.includes("does not exist") || m.includes("ai_generations")) {
        throw new Error("AI quota table not setup. Please run supabase/migrations/0002_ai_generation_limit.sql in Supabase SQL Editor.");
      }
      throw new Error("Failed to check generation limit");
    }
    if ((recheckCount ?? 0) >= 3) {
      throw new Error("Generation limit reached (3/3). You have used all your AI generations.");
    }

    // 3) Upload to private bucket
    const filePath = `${boardId}/${crypto.randomUUID()}.png`;
    const { error: uploadError } = await supabase.storage
      .from("board-images")
      .upload(filePath, imageBytes, { contentType });

    if (uploadError) {
      console.error("[generateImageFn] upload failed:", uploadError);
      // As a last resort, return a data URL so the canvas can still display it
      // (board_items can store data URLs, though not ideal for persistence)
      if (uploadError.message?.includes("row-level security") || uploadError.message?.includes("policy")) {
        throw new Error(`Upload denied: check board ownership. (${uploadError.message})`);
      }
      throw new Error(`Upload failed: ${uploadError.message}`);
    }

    const { data: signed, error: signError } = await supabase.storage
      .from("board-images")
      .createSignedUrl(filePath, 3600);

    if (signError || !signed?.signedUrl) {
      console.error("[generateImageFn] sign failed:", signError);
      throw new Error(`Failed to create image URL: ${signError?.message ?? "unknown"}`);
    }

    // 4) Log generation for quota (DB trigger enforces hard 3/3 cap)
    const { error: logError } = await supabase.from("ai_generations").insert({
      user_id: userId,
      board_id: boardId,
      prompt: prompt.slice(0, 1000),
      model: usedModel ?? CF_MODEL ?? null,
    });
    if (logError) {
      const lm = (logError as any).message ?? String(logError);
      const lc = (logError as any).code ?? "";
      console.error("[generateImageFn] log failed:", logError);
      if (lm.includes("limit reached")) {
        // Race: another request filled quota. Clean up uploaded image best-effort.
        await supabase.storage.from("board-images").remove([filePath]).catch(() => {});
        throw new Error("Generation limit reached (3/3). You have used all your AI generations.");
      }
      if (lm.includes("does not exist") || lm.includes("ai_generations") || lc === "42P01") {
        // Table missing is fatal for quota — image was generated but not counted. Surface clearly.
        await supabase.storage.from("board-images").remove([filePath]).catch(() => {});
        throw new Error("AI quota table not setup. Please run supabase/migrations/0002_ai_generation_limit.sql in Supabase SQL Editor.");
      }
      // Other log failures: still return image but warn (should not happen)
      console.warn("[generateImageFn] non-fatal log error, returning image despite:", lm);
    }

    return { image_url: signed.signedUrl };
  });
