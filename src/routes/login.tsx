import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { DotGridBg } from "@/components/canvas/DotGridBg";

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>) => ({
    redirect: (search.redirect as string) || "/dashboard",
  }),
  beforeLoad: ({ context, search }) => {
    if (context.auth.isLoading) return;
    if (context.auth.isAuthenticated) {
      const raw = search.redirect || "/dashboard";
      // harden: block protocol-relative // and external hosts, only allow absolute paths
      const getSafe = (r: string) => {
        if (!r || r.startsWith("//")) return "/dashboard";
        if (r.startsWith("http://") || r.startsWith("https://")) {
          try {
            const u = new URL(r);
            const p = u.pathname + u.search;
            return p.startsWith("/") && !p.startsWith("//") ? p : "/dashboard";
          } catch {
            return "/dashboard";
          }
        }
        if (!r.startsWith("/")) return "/dashboard";
        return r;
      };
      const target = getSafe(raw);
      throw redirect({ to: target as any });
    }
  },
  component: LoginPage,
});

function LoginPage() {
  const search = Route.useSearch();
  const { auth } = Route.useRouteContext();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const friendlyAuthError = (message: string) => {
    if (/invalid login credentials/i.test(message)) return "Incorrect email or password.";
    if (/email not confirmed/i.test(message)) return "Please confirm your email before signing in.";
    if (/too many requests|rate limit/i.test(message)) return "Too many attempts. Try again in a moment.";
    return message;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setLoading(false);
    if (error) {
      // js-early-exit: surface a specific, actionable message instead of raw API text
      toast.error(friendlyAuthError(error.message));
      return;
    }
    // Router will auto-redirect via beforeLoad once auth state updates
  };

  const handleGoogle = async () => {
    setGoogleLoading(true);
    const redirectTo = (search.redirect as string) || "/dashboard";
    const safeRedirect = redirectTo.startsWith("/") && !redirectTo.startsWith("//") ? redirectTo : "/dashboard";
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: window.location.origin + "/login?redirect=" + encodeURIComponent(safeRedirect),
      },
    });
    setGoogleLoading(false);
    if (error) {
      toast.error(friendlyAuthError(error.message));
    }
  };



  if (auth.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-muted-foreground/30 border-t-foreground" aria-hidden />
      </div>
    );
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4">
      <DotGridBg />
      <div className="relative z-10 w-full max-w-sm rounded-lg border border-border bg-card/90 p-8 shadow-sm backdrop-blur-sm">
        <div className="mb-8 text-center">
          <Link to="/" className="text-3xl font-semibold tracking-tight text-foreground">
            Visio
          </Link>
          <p className="mt-2 text-sm text-muted-foreground">Sign in to your account</p>
        </div>

        <button
          onClick={handleGoogle}
          disabled={googleLoading || loading}
          aria-busy={googleLoading}
          className="mb-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-md border border-border bg-card px-4 py-2.5 text-sm font-medium text-foreground shadow-sm transition-colors hover:bg-muted disabled:opacity-50"
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24">
            <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4" />
            <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
            <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
            <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
          </svg>
          {googleLoading ? "Signing in…" : "Continue with Google"}
        </button>

        <div className="mb-4 flex items-center gap-3">
          <div className="h-px flex-1 bg-border" />
          <span className="text-xs text-muted-foreground">or</span>
          <div className="h-px flex-1 bg-border" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-foreground">Email</label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              disabled={loading || googleLoading}
              aria-describedby="email-hint"
              className="w-full min-h-11 rounded-md border border-input bg-card px-3 py-2.5 text-sm text-foreground shadow-sm outline-none placeholder:text-muted-foreground focus:border-primary focus:ring-1 focus:ring-ring disabled:opacity-50"
              placeholder="you@example.com"
            />
          </div>
          <div>
            <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-foreground">Password</label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
              autoComplete="current-password"
              disabled={loading || googleLoading}
              className="w-full min-h-11 rounded-md border border-input bg-card px-3 py-2.5 text-sm text-foreground shadow-sm outline-none placeholder:text-muted-foreground focus:border-primary focus:ring-1 focus:ring-ring disabled:opacity-50"
              placeholder="••••••••"
            />
          </div>
          <button
            type="submit"
            disabled={loading || googleLoading}
            aria-busy={loading}
            className="w-full min-h-11 rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 disabled:opacity-50"
          >
            {loading ? "Signing in…" : "Sign In"}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-muted-foreground">
          Don't have an account?{" "}
          <Link to="/signup" className="font-medium text-primary hover:underline">Sign up</Link>
        </p>
      </div>
    </div>
  );
}
