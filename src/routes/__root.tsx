import { Outlet, createRootRouteWithContext, HeadContent, Scripts, useRouter, Link } from "@tanstack/react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/sonner";
import { useAuth, type AuthState } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { useEffect, useState } from "react";


import appCss from "../styles.css?url";

// js-cache-function-results / server-hoist-static-io: derive once, not per render
const supabaseHints = (() => {
  const url = import.meta.env["VITE_SUPABASE_URL"];
  if (!url) return [];
  try {
    return [
      { rel: "preconnect", href: new URL(url).origin },
      { rel: "dns-prefetch", href: new URL(url).origin },
    ];
  } catch {
    return [];
  }
})();

function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 1000 * 30,
        retry: 1,
        refetchOnWindowFocus: false,
      },
    },
  });
}

interface RouterContext {
  auth: AuthState;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  beforeLoad: async () => {
    const { data: { session } } = await supabase.auth.getSession();
    return {
      auth: {
        isAuthenticated: !!session,
        user: session?.user ?? null,
        session,
        isLoading: false,
      } as AuthState,
    };
  },
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Visio — Visual mood boards" },
      { name: "description", content: "Collect, organize, and share visual inspiration on a spatial canvas." },
      { name: "author", content: "Visio" },
      { property: "og:title", content: "Visio — Visual mood boards" },
      { property: "og:description", content: "Collect, organize, and share visual inspiration on a spatial canvas." },
      { property: "og:type", content: "website" },
      { name: "twitter:title", content: "Visio — Visual mood boards" },
      { name: "twitter:description", content: "Collect, organize, and share visual inspiration on a spatial canvas." },
      { property: "og:image", content: "https://storage.googleapis.com/gpt-engineer-file-uploads/b9uXYmgdTyWTYhHfslbu4ZrHRZ73/social-images/social-1775640592663-inspo.webp" },
      { name: "twitter:image", content: "https://storage.googleapis.com/gpt-engineer-file-uploads/b9uXYmgdTyWTYhHfslbu4ZrHRZ73/social-images/social-1775640592663-inspo.webp" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
      { rel: "icon", type: "image/png", sizes: "32x32", href: "/favicon-32.png" },
      { rel: "icon", type: "image/png", sizes: "16x16", href: "/favicon-16.png" },
      { rel: "apple-touch-icon", sizes: "180x180", href: "/apple-touch-icon.png" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      // rendering-resource-hints: preconnect to the actual Supabase project origin
      ...supabaseHints,
      // Single combined stylesheet — no per-weight preload (would go unused)
      { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Albert+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: RootNotFound,
});

function RootNotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background px-4">
      <h1 className="text-4xl font-semibold tracking-tight text-foreground">404</h1>
      <p className="text-muted-foreground">This page doesn't exist.</p>
      <Link to="/" className="text-sm font-medium text-primary underline-offset-4 hover:underline">
        Go home
      </Link>
    </div>
  );
}

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const router = useRouter();
  const auth = useAuth();
  const [queryClient] = useState(() => createQueryClient());

  // When auth state changes, invalidate the router so beforeLoad re-runs
  useEffect(() => {
    router.invalidate();
  }, [auth.isAuthenticated, auth.isLoading, router]);

  // Avoid 2s flash of login for already-authenticated users:
  // While Supabase restores session from localStorage, keep a neutral loading
  // shell instead of rendering the (wrong) public route.
  if (auth.isLoading) {
    return (
      <QueryClientProvider client={queryClient}>
        <div className="flex min-h-screen items-center justify-center bg-background">
          <div className="flex flex-col items-center gap-3">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-muted-foreground/30 border-t-foreground" aria-hidden />
            <p className="text-sm text-muted-foreground" aria-live="polite">Loading…</p>
          </div>
        </div>
        <Toaster position="bottom-right" richColors closeButton />
      </QueryClientProvider>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <Outlet />
      <Toaster position="bottom-right" richColors closeButton />
    </QueryClientProvider>
  );
}
