import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { batchSignUrls } from "@/utils/sign-urls.functions";
import { useAuth } from "@/hooks/use-auth";
import { Plus, LayoutGrid, LogOut, Sun, Moon, Pencil, ImagePlus, GripVertical, Trash2, Search } from "lucide-react";
import { useTheme } from "@/hooks/use-theme";
import { motion } from "framer-motion";
import { format } from "date-fns";
import { useState, useRef, useCallback, useMemo, memo, useDeferredValue, useTransition } from "react";
import { preloadImage } from "@/hooks/use-konva-image";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  rectSortingStrategy,
  useSortable,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

export const Route = createFileRoute("/_authenticated/dashboard")({
  component: Dashboard,
});

function Dashboard() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { auth } = Route.useRouteContext();
  const { session } = useAuth();
  const accessToken = session?.access_token ?? null;
  const [search, setSearch] = useState("");
  const [isPending, startTransition] = useTransition();
  const deferredSearch = useDeferredValue(search);

  const { data: boards, isLoading, isError: boardsError, error: boardsErr } = useQuery({
    queryKey: ["boards", accessToken ? "signed" : "raw"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("boards")
        .select("*, board_items(count)")
        .order("sort_order", { ascending: true });
      if (error) throw error;
      if (!data?.length) return data ?? [];
      const thumbnailUrls = data.map((b) => b.thumbnail_url).filter((url): url is string => !!url);
      if (thumbnailUrls.length === 0) return data;
      if (!accessToken) return data;

      try {
        const { signedMap } = await batchSignUrls({
          data: { urls: thumbnailUrls },
          headers: { Authorization: `Bearer ${accessToken}` },
        });

        return data.map((b) => ({
          ...b,
          thumbnail_url: b.thumbnail_url ? (signedMap[b.thumbnail_url] ?? b.thumbnail_url) : null,
        }));
      } catch {
        return data;
      }
    },
    enabled: !!accessToken,
    staleTime: 1000 * 30,
    gcTime: 1000 * 60 * 5,
  });

  // rerender-use-deferred-value + rerender-transitions: keep input responsive while filtering
  const filteredBoards = useMemo(() => {
    if (!boards) return [];
    if (!deferredSearch.trim()) return boards;
    const q = deferredSearch.toLowerCase();
    return boards.filter((b) => b.title.toLowerCase().includes(q));
  }, [boards, deferredSearch]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } })
  );

  const reorderBoards = useMutation({
    mutationFn: async (orderedIds: string[]) => {
      // async-parallel: all updates in one tick
      const updates = orderedIds.map((id, i) =>
        supabase.from("boards").update({ sort_order: i }).eq("id", id)
      );
      await Promise.all(updates);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["boards"] });
    },
    onError: () => toast.error("Failed to reorder boards"),
  });

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      // disable reorder while filtering
      if (search.trim()) return;
      if (!over || active.id === over.id || !filteredBoards.length) return;
      const oldIndex = filteredBoards.findIndex((b) => b.id === active.id);
      const newIndex = filteredBoards.findIndex((b) => b.id === over.id);
      if (oldIndex === -1 || newIndex === -1) return;
      const reordered = arrayMove(filteredBoards, oldIndex, newIndex);
      // optimistic — keep query key shape consistent
      queryClient.setQueryData(["boards", accessToken ? "signed" : "raw"], reordered);
      reorderBoards.mutate(reordered.map((b) => b.id));
    },
    [filteredBoards, queryClient, reorderBoards, search, accessToken]
  );

  const createBoard = useMutation({
    mutationFn: async () => {
      if (!auth.user?.id) throw new Error("Not authenticated");
      const { data, error } = await supabase
        .from("boards")
        .insert({ title: "Untitled Board", user_id: auth.user.id })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["boards"] });
      navigate({ to: "/boards/$boardId", params: { boardId: data.id } });
      toast.success("Board created");
    },
    onError: () => toast.error("Failed to create board"),
  });

  const handleSignOut = useCallback(async () => {
    await supabase.auth.signOut();
    navigate({ to: "/" });
  }, [navigate]);

  return (
    <div
      className="min-h-screen bg-background"
      style={{
        backgroundImage: "radial-gradient(circle, var(--canvas-dot) 1.15px, transparent 1.15px)",
        backgroundSize: "32px 32px",
      }}
    >
      <header className="sticky top-0 z-10 border-b border-border bg-background/80 backdrop-blur-md supports-[backdrop-filter]:bg-background/70">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <h1 className="text-[1.35rem] font-semibold tracking-tight text-foreground">Visio</h1>
            <span className="hidden sm:inline-flex items-center rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
              {filteredBoards.length} boards
            </span>
          </div>
          <div className="flex items-center gap-2">
            {/* Search — accessible, deferred + transition (rerender-use-deferred-value) */}
            <div className="relative hidden sm:flex items-center">
              <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-muted-foreground" aria-hidden />
              <input
                value={search}
                onChange={(e) => startTransition(() => setSearch(e.target.value))}
                placeholder="Search boards…"
                aria-label="Search boards"
                className="h-9 w-56 rounded-md border border-input bg-card pl-8 pr-3 text-sm text-foreground placeholder:text-muted-foreground/70 outline-none focus:border-ring focus:ring-1 focus:ring-ring"
              />
              {isPending && <span className="absolute right-2.5 h-2 w-2 animate-pulse rounded-full bg-primary" aria-hidden />}
            </div>
            <button
              onClick={() => createBoard.mutate()}
              disabled={createBoard.isPending}
              className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">New board</span>
              <span className="sm:hidden">New</span>
            </button>
            <ThemeToggle />
            <button
              onClick={handleSignOut}
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              aria-label="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
        {/* Mobile search */}
        <div className="mx-auto max-w-6xl px-6 pb-3 sm:hidden">
          <div className="relative flex items-center">
            <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-muted-foreground" aria-hidden />
            <input
              value={search}
              onChange={(e) => startTransition(() => setSearch(e.target.value))}
              placeholder="Search boards…"
              aria-label="Search boards"
              className="h-9 w-full rounded-md border border-input bg-card pl-8 pr-3 text-sm outline-none focus:border-ring focus:ring-1 focus:ring-ring"
            />
            {isPending && <span className="absolute right-2.5 h-2 w-2 animate-pulse rounded-full bg-primary" aria-hidden />}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-8 sm:py-10">
        {isLoading ? (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="aspect-[4/3] animate-pulse rounded-xl bg-muted" />
            ))}
          </div>
        ) : boardsError ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <p className="text-sm font-medium text-foreground">Failed to load boards</p>
            <p className="mt-1 max-w-sm text-xs text-muted-foreground">{(boardsErr as Error)?.message ?? "Network error. Please try again."}</p>
            <button onClick={() => queryClient.invalidateQueries({ queryKey: ["boards"] })} className="mt-4 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">Retry</button>
          </div>
        ) : !boards?.length ? (
          <EmptyState onCreate={() => createBoard.mutate()} isPending={createBoard.isPending} />
        ) : filteredBoards.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <p className="text-sm font-medium text-foreground">No boards match “{search}”</p>
            <button onClick={() => setSearch("")} className="mt-3 text-sm text-primary underline-offset-4 hover:underline">Clear search</button>
          </div>
        ) : (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={filteredBoards.map((b) => b.id)} strategy={rectSortingStrategy}>
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {filteredBoards.map((board, index) => (
                  <SortableBoardCard key={board.id} board={board} index={index} />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        )}
      </main>
    </div>
  );
}

function EmptyState({ onCreate, isPending }: { onCreate: () => void; isPending: boolean }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.25, 0.46, 0.45, 0.94] }}
      className="flex flex-col items-center justify-center py-32 text-center"
    >
      <div className="mb-6 rounded-full bg-muted p-5">
        <LayoutGrid className="h-6 w-6 text-muted-foreground" />
      </div>
      <p className="mb-3 text-lg font-medium tracking-tight text-foreground">No boards yet</p>
      <p className="mb-8 text-sm text-muted-foreground/70">
        Create your first mood board to start collecting inspiration.
      </p>
      <button
        onClick={onCreate}
        disabled={isPending}
        className="inline-flex items-center gap-2 rounded-md border border-border px-5 py-2.5 text-sm font-semibold text-foreground shadow-sm transition-colors hover:bg-muted disabled:opacity-50"
      >
        <Plus className="h-4 w-4" />
        Create first board
      </button>
    </motion.div>
  );
}

const SortableBoardCard = memo(function SortableBoardCard({ board, index }: { board: any; index: number }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: board.id });

  const style = useMemo(
    () => ({
      transform: CSS.Transform.toString(transform),
      transition,
      opacity: isDragging ? 0.5 : 1,
      zIndex: isDragging ? 10 : undefined,
    }),
    [transform, transition, isDragging]
  );

  const dragHandleProps = useMemo(() => ({ ...attributes, ...listeners }), [attributes, listeners]);

  return (
    <div ref={setNodeRef} style={style}>
      <BoardCard board={board} index={index} dragHandleProps={dragHandleProps} />
    </div>
  );
});

type BoardWithCount = {
  id: string;
  title: string;
  thumbnail_url: string | null;
  updated_at: string;
  board_items?: { count: number }[];
};

const BoardCard = memo(function BoardCard({ board, index, dragHandleProps }: { board: BoardWithCount; index: number; dragHandleProps?: Record<string, unknown> }) {
  const itemCount = useMemo(() => board.board_items?.[0]?.count ?? 0, [board.board_items]);
  const queryClient = useQueryClient();
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleValue, setTitleValue] = useState(board.title);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const updateBoard = useMutation({
    mutationFn: async (updates: { title?: string; thumbnail_url?: string }) => {
      const { error } = await supabase.from("boards").update(updates).eq("id", board.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["boards"] });
    },
  });

  const deleteBoard = useMutation({
    mutationFn: async () => {
      // Delete items first, then the board
      const { error: itemsError } = await supabase.from("board_items").delete().eq("board_id", board.id);
      if (itemsError) throw itemsError;
      const { error } = await supabase.from("boards").delete().eq("id", board.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Board deleted");
      queryClient.invalidateQueries({ queryKey: ["boards"] });
    },
    onError: () => {
      toast.error("Failed to delete board");
    },
  });

  const handleTitleSubmit = () => {
    setEditingTitle(false);
    if (titleValue.trim() && titleValue !== board.title) {
      updateBoard.mutate({ title: titleValue.trim() });
    } else {
      setTitleValue(board.title);
    }
  };

  const handleThumbnailUpload = async (file: File) => {
    const ext = file.name.split(".").pop();
    const path = `${board.id}/thumbnail.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from("board-images")
      .upload(path, file, { upsert: true });

    if (uploadError) {
      toast.error("Upload failed");
      return;
    }

    // Store the raw storage path, not a public URL
    updateBoard.mutate({ thumbnail_url: path });
  };

  // bundle-preload: hover preload
  const handlePreload = useCallback(() => {
    if (board.thumbnail_url) preloadImage(board.thumbnail_url);
  }, [board.thumbnail_url]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: Math.min(index * 0.04, 0.2), ease: [0.25, 0.46, 0.45, 0.94] }}
      onHoverStart={handlePreload}
    >
      <div className="group overflow-hidden rounded-xl border border-border bg-card shadow-sm transition-all hover:border-primary/30 hover:shadow-md">
        <Link
          to="/boards/$boardId"
          params={{ boardId: board.id }}
          className="block"
          onMouseEnter={handlePreload}
        >
          <div className="relative aspect-[4/3] overflow-hidden bg-muted">
            {board.thumbnail_url ? (
              <img
                src={board.thumbnail_url}
                alt={board.title}
                width={400}
                height={300}
                sizes="(max-width:640px) 100vw, (max-width:1024px) 50vw, 33vw"
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                loading="lazy"
                decoding="async"
              />
            ) : (
              <div className="flex h-full items-center justify-center bg-gradient-to-br from-muted to-muted/50">
                <div className="grid grid-cols-3 gap-1.5 opacity-[0.12]">
                  {[...Array(9)].map((_, i) => (
                    <div key={i} className="h-4 w-4 rounded-sm bg-foreground" />
                  ))}
                </div>
              </div>
            )}
            {/* Thumbnail upload overlay */}
            <button
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                fileInputRef.current?.click();
              }}
              className="absolute bottom-2 right-2 flex h-7 w-7 cursor-pointer items-center justify-center rounded-md bg-card/90 text-muted-foreground opacity-0 shadow-sm backdrop-blur-sm transition-all hover:bg-card hover:text-foreground group-hover:opacity-100 focus:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring"
              title="Change thumbnail"
              aria-label="Change thumbnail"
            >
              <ImagePlus className="h-3.5 w-3.5" />
            </button>
          </div>
        </Link>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleThumbnailUpload(file);
            e.target.value = "";
          }}
        />

        <div className="flex items-start gap-2 p-4">
          <div className="min-w-0 flex-1">
            {editingTitle ? (
              <input
                autoFocus
                value={titleValue}
                onChange={(e) => setTitleValue(e.target.value)}
                onBlur={handleTitleSubmit}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleTitleSubmit();
                  if (e.key === "Escape") {
                    setTitleValue(board.title);
                    setEditingTitle(false);
                  }
                }}
                aria-label="Board title"
                className="w-full rounded border border-ring bg-transparent px-1.5 py-0.5 text-sm font-medium tracking-tight text-card-foreground outline-none focus:ring-1 focus:ring-ring"
              />
            ) : (
              <Link
                to="/boards/$boardId"
                params={{ boardId: board.id }}
                className="block truncate text-sm font-medium tracking-tight text-card-foreground hover:underline"
              >
                {board.title}
              </Link>
            )}
            <div className="mt-1.5 flex items-center gap-2">
              <span className="text-xs tabular-nums text-muted-foreground">
                {itemCount} {itemCount === 1 ? "item" : "items"}
              </span>
              <span className="text-muted-foreground/30" aria-hidden>·</span>
              <span className="text-xs tabular-nums text-muted-foreground">
                {format(new Date(board.updated_at), "MMM d")}
              </span>
            </div>
          </div>
          <button
            onClick={() => setEditingTitle(true)}
            className="mt-0.5 flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground opacity-0 transition-all hover:bg-muted hover:text-foreground group-hover:opacity-100 focus:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring"
            title="Rename board"
            aria-label="Rename board"
          >
            <Pencil className="h-3 w-3" />
          </button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <button
                className="mt-0.5 flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground opacity-0 transition-all hover:bg-destructive/10 hover:text-destructive group-hover:opacity-100 focus:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring"
                title="Delete board"
                aria-label="Delete board"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete "{board.title}"?</AlertDialogTitle>
                <AlertDialogDescription>
                  This will permanently delete this board and all its items. This action cannot be undone.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => deleteBoard.mutate()}
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                >
                  Delete
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          <div
            {...dragHandleProps}
            className="mt-0.5 flex h-6 w-6 shrink-0 cursor-grab items-center justify-center rounded text-muted-foreground opacity-0 transition-all hover:bg-muted hover:text-foreground group-hover:opacity-100 active:cursor-grabbing focus:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring"
            title="Drag to reorder (or use keyboard)"
            aria-label="Drag to reorder board"
          >
            <GripVertical className="h-3 w-3" aria-hidden />
          </div>
        </div>
      </div>
    </motion.div>
   );
});

function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  return (
    <button
      onClick={toggleTheme}
      className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
    >
      {theme === "light" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
    </button>
  );
}
