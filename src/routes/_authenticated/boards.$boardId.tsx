import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { batchSignUrls } from "@/utils/sign-urls.functions";
import { useAuth } from "@/hooks/use-auth";
import { useMemo, lazy, Suspense } from "react";

// bundle-preload + async-parallel: start the heavy Konva chunk download at module
// scope so it runs in PARALLEL with the board/items queries instead of serially
// after they resolve (was: queries -> spinner -> start chunk download -> canvas).
const canvasWorkspacePromise = import("@/components/canvas/CanvasWorkspace");
const CanvasWorkspace = lazy(() =>
  canvasWorkspacePromise.then((m) => ({ default: m.CanvasWorkspace }))
);

export const Route = createFileRoute("/_authenticated/boards/$boardId")({
  component: BoardPage,
});

function BoardPage() {
  const { boardId } = Route.useParams();
  const queryClient = useQueryClient();
  const { session } = useAuth();
  // cache token primitive (rerender-dependencies: avoid object dep)
  const accessToken = session?.access_token ?? null;

  const { data: board, isLoading: boardLoading, isError: boardError, error: boardErr } = useQuery({
    queryKey: ["board", boardId],
    queryFn: async () => {
      const { data, error } = await supabase.from("boards").select("*").eq("id", boardId).single();
      if (error) throw error;
      return data;
    },
    staleTime: 1000 * 30,
  });

  const { data: items, isLoading: itemsLoading, isError: itemsError, error: itemsErr } = useQuery({
    queryKey: ["board-items", boardId, accessToken ? "signed" : "raw"],
    // server-parallel-fetching + async-cheap-condition-before-await
    queryFn: async (): Promise<import("@/lib/canvas-types").BoardItem[]> => {
      const { data, error } = await supabase
        .from("board_items")
        .select("*")
        .eq("board_id", boardId)
        .order("z_index", { ascending: true });
      if (error) throw error;
      if (!data?.length) return (data ?? []) as unknown as import("@/lib/canvas-types").BoardItem[];

      // cheap check first — avoid signing call if no urls or no token
      const imageUrls = data.map((item) => item.image_url).filter((url): url is string => !!url);
      if (imageUrls.length === 0) return data as unknown as import("@/lib/canvas-types").BoardItem[];
      if (!accessToken) return data as unknown as import("@/lib/canvas-types").BoardItem[];

      // single batched call (async-parallel if further independent ops added) — fallback to raw on sign failure
      try {
        const { signedMap } = await batchSignUrls({
          data: { urls: imageUrls },
          headers: { Authorization: `Bearer ${accessToken}` },
        });

        // js-combine-iterations: map once
        return data.map((item) => ({
          ...item,
          image_url: item.image_url ? (signedMap[item.image_url] ?? item.image_url) : null,
        })) as import("@/lib/canvas-types").BoardItem[];
      } catch {
        return data as import("@/lib/canvas-types").BoardItem[];
      }
    },
    enabled: !!accessToken,
    staleTime: 1000 * 15,
    gcTime: 1000 * 60 * 5,
  });

  const sortedItems = useMemo(() => {
    if (!items) return [];
    // already sorted by z_index in query — no extra sort needed here
    return items;
  }, [items]);

  const updateTitle = useMutation({
    mutationFn: async (title: string) => {
      const trimmed = title.trim();
      if (!trimmed) throw new Error("Title cannot be empty");
      const { error } = await supabase.from("boards").update({ title: trimmed }).eq("id", boardId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["board", boardId] });
      queryClient.invalidateQueries({ queryKey: ["boards"] });
    },
  });

  if (boardLoading || itemsLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-background" aria-live="polite" aria-busy="true">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" aria-hidden />
        <span className="sr-only">Loading board</span>
      </div>
    );
  }

  if (boardError || itemsError) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-4 bg-background px-4 text-center">
        <p className="text-sm font-medium text-foreground">Failed to load board</p>
        <p className="max-w-sm text-xs text-muted-foreground">{(boardErr as Error)?.message || (itemsErr as Error)?.message || "Network error. Please try again."}</p>
        <div className="flex gap-2">
          <button onClick={() => queryClient.invalidateQueries({ queryKey: ["board", boardId] })} className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">Retry</button>
          <Link to="/dashboard" className="rounded-md border border-border px-4 py-2 text-sm font-medium">Back to dashboard</Link>
        </div>
      </div>
    );
  }

  if (!board) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-4 bg-background">
        <p className="font-mono text-sm text-muted-foreground">Board not found</p>
        <Link to="/dashboard" className="text-sm text-primary underline-offset-4 hover:underline">
          Back to dashboard
        </Link>
      </div>
    );
  }

  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center bg-background" aria-live="polite" aria-busy="true">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" aria-hidden />
          <span className="sr-only">Loading canvas</span>
        </div>
      }
    >
      <CanvasWorkspace
        board={board}
        items={sortedItems ?? []}
        onTitleChange={(title) => updateTitle.mutate(title)}
      />
    </Suspense>
  );
}
