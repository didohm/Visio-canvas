import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { User, Session } from "@supabase/supabase-js";

export interface AuthState {
  isAuthenticated: boolean;
  user: User | null;
  session: Session | null;
  isLoading: boolean;
}

export function useAuth(): AuthState {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let mounted = true;

    const cleanAuthUrl = () => {
      if (typeof window === 'undefined') return;
      const { hash, search, pathname } = window.location;
      const hasTokensInHash = hash.includes('access_token') || hash.includes('refresh_token') || hash.includes('error_description');
      const hasCodeInSearch = search.includes('code=');
      if (hasTokensInHash || hasCodeInSearch) {
        // Keep pathname + search without code param, drop hash
        const url = new URL(window.location.href);
        url.hash = '';
        if (hasCodeInSearch) {
          url.searchParams.delete('code');
          url.searchParams.delete('error');
          url.searchParams.delete('error_description');
        }
        window.history.replaceState(null, '', url.pathname + url.search);
      }
    };

    // Fast initial check — resolves from localStorage without network
    // With detectSessionInUrl:true, getSession() will also parse #access_token or ?code
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!mounted) return;
      setSession(session);
      setUser(session?.user ?? null);
      setIsLoading(false);
      if (session) cleanAuthUrl();
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        if (!mounted) return;
        setSession(session);
        setUser(session?.user ?? null);
        setIsLoading(false);
        if (session) cleanAuthUrl();
      }
    );

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  return {
    isAuthenticated: !!session,
    user,
    session,
    isLoading,
  };
}
