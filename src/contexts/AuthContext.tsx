import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { User, Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { AUTH_BYPASS, BYPASS_ADMIN_EMAIL, BYPASS_ADMIN_PASSWORD } from "@/lib/authBypass";

interface AuthState {
  user: User | null;
  session: Session | null;
  loading: boolean;
  signUp: (email: string, password: string, name: string, role: string) => Promise<{ error: string | null }>;
  signIn: (email: string, password: string, role?: string) => Promise<{ error: string | null; retryAfterSeconds?: number }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState>({} as AuthState);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  // Ref mirror of `session` so async auth listeners can inspect the current
  // token expiry without capturing stale closure state.
  const sessionRef = useRef<Session | null>(null);
  // Flip to true only around a user-initiated `signOut()` so we can tell
  // deliberate sign-outs from transient SDK `SIGNED_OUT` events fired after a
  // failed background refresh (e.g. mid-upload) where our access token is
  // still valid.
  const signOutInFlightRef = useRef(false);
  // True while the server is being asked whether an unexpected sign-out is real, so repeated events ask once.
  const verifyingSignOutRef = useRef(false);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  const parseFunctionResponse = async (response: Response) => {
    const rawBody = await response.text();

    if (!rawBody) {
      return {};
    }

    try {
      return JSON.parse(rawBody);
    } catch {
      return { error: rawBody };
    }
  };

  const applySessionFromFunctionResponse = async (payload: any) => {
    const sessionPayload = payload?.session ?? payload;
    const access_token = sessionPayload?.access_token;
    const refresh_token = sessionPayload?.refresh_token;

    if (!access_token || !refresh_token) {
      return null;
    }

    const { data, error } = await supabase.auth.setSession({
      access_token,
      refresh_token,
    });

    if (error) {
      return error.message;
    }

    setSession(data.session);
    setUser(data.user);
    return null;
  };

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, newSession) => {
      // A failed background refresh (e.g. mid-upload) fires SIGNED_OUT while the
      // access token we hold has not expired. Keep the user on the page, but ask
      // the server whether it still accepts that token: a session ended elsewhere
      // is a real sign-out, and keeping it would leave every request failing
      // with "Sign in required" on a page that still looks signed in.
      if (!newSession && !signOutInFlightRef.current) {
        const held = sessionRef.current;
        if (held?.expires_at && held.expires_at * 1000 > Date.now()) {
          setLoading(false);
          if (verifyingSignOutRef.current) return;
          verifyingSignOutRef.current = true;
          // Deferred: auth calls made inside this callback can stall the client.
          setTimeout(() => {
            supabase.auth.getUser(held.access_token)
              .then(({ error }) => {
                const rejected = !!error && (error.status === 401 || error.status === 403);
                if (!rejected) { console.warn("[Auth] Ignoring spurious sign-out; access token still valid"); return; }
                if (sessionRef.current !== held) return;
                setSession(null);
                setUser(null);
              })
              .catch(() => undefined)
              .finally(() => { verifyingSignOutRef.current = false; });
          }, 0);
          return;
        }
      }
      setSession(newSession);
      setUser(newSession?.user ?? null);
      setLoading(false);
    });

    const ensureBypassAdminSession = async () => {
      // TEMPORARY: when AUTH_BYPASS is on, auto-sign-in as the seeded admin
      // so RLS-protected queries still resolve via is_admin(auth.uid()).
      try {
        let { error } = await supabase.auth.signInWithPassword({
          email: BYPASS_ADMIN_EMAIL,
          password: BYPASS_ADMIN_PASSWORD,
        });
        if (error) {
          // Admin may not exist yet — invoke seeder, then retry once.
          await fetch(
            `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/seed-admin`,
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
              },
            }
          );
          ({ error } = await supabase.auth.signInWithPassword({
            email: BYPASS_ADMIN_EMAIL,
            password: BYPASS_ADMIN_PASSWORD,
          }));
          if (error) console.warn("[AUTH_BYPASS] admin auto-signin failed:", error.message);
        }
      } catch (err) {
        console.warn("[AUTH_BYPASS] admin auto-signin error:", err);
      }
    };

    let timeout: ReturnType<typeof setTimeout> | null = null;

    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!session && AUTH_BYPASS) {
        // Don't arm the safety timeout while the bypass sign-in is in-flight —
        // otherwise `loading` flips to false before `user` is populated and
        // consumers (e.g. TeacherOnboarding) see authLoading=false && user=null
        // and skip their data fetch.
        await ensureBypassAdminSession();
        const { data } = await supabase.auth.getSession();
        setSession(data.session);
        setUser(data.session?.user ?? null);
      } else {
        setSession(session);
        setUser(session?.user ?? null);
      }
      setLoading(false);
    });

    // Safety timeout — only used when there's no bypass to wait on.
    if (!AUTH_BYPASS) {
      timeout = setTimeout(() => {
        setLoading(false);
      }, 3000);
    } else {
      // With bypass on, give the sign-in round-trip a generous ceiling
      // so a stalled network still unblocks the UI eventually.
      timeout = setTimeout(() => {
        setLoading(false);
      }, 8000);
    }

    return () => {
      subscription.unsubscribe();
      if (timeout) clearTimeout(timeout);
    };
  }, []);

  const signUp = async (email: string, password: string, name: string, role: string) => {
    // Student signups go through edge function to bypass per-IP rate limits
    if (role === "student") {
      try {
        const response = await fetch(
          `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/student-signup`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
            },
            body: JSON.stringify({ email, password, name }),
          }
        );
        const data = await parseFunctionResponse(response);
        if (!response.ok) {
          return { error: data?.error || data?.message || data?.msg || "Signup failed" };
        }

        // If tokens returned, hydrate session immediately (auto-confirmed account)
        if (data?.access_token) {
          const sessionError = await applySessionFromFunctionResponse(data);
          if (sessionError) {
            return { error: sessionError };
          }
        }

        return { error: null };
      } catch (err: any) {
        return { error: err.message || "Signup failed" };
      }
    }

    // Non-student roles use standard auth signup
    const metadata: Record<string, string> = { name, role };
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: window.location.origin,
        data: metadata,
      },
    });
    if (error) {
      if (error.message?.toLowerCase().includes("signups not allowed") || error.message?.toLowerCase().includes("signup_disabled")) {
        return { error: "SIGNUPS_DISABLED" };
      }
      return { error: error.message };
    }
    if (data.user && data.user.identities && data.user.identities.length === 0) {
      return { error: "An account with this email already exists. Please sign in instead." };
    }
    return { error: null };
  };

  const signIn = async (email: string, password: string, role?: string) => {
    // All roles sign in through the backend so failed attempts are rate limited per IP + account
    {
      try {
        const response = await fetch(
          `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/student-signin`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
            },
            body: JSON.stringify({ email, password, role: role === "teacher" || role === "admin" ? role : "student" }),
          }
        );
        const data = await parseFunctionResponse(response);
        if (!response.ok) {
          return { error: data?.error || data?.message || data?.msg || "Sign in failed", retryAfterSeconds: typeof data?.retryAfterSeconds === "number" ? data.retryAfterSeconds : undefined };
        }

        const sessionError = await applySessionFromFunctionResponse(data);
        if (sessionError) {
          return { error: sessionError };
        }

        return { error: null };
      } catch (err: any) {
        return { error: err.message || "Sign in failed" };
      }
    }

  };

  const signOut = async () => {
    signOutInFlightRef.current = true;
    try {
      await supabase.auth.signOut();
      setSession(null);
      setUser(null);
    } finally {
      // Give the auth listener a tick to observe the SIGNED_OUT event before
      // we drop the guard flag.
      setTimeout(() => { signOutInFlightRef.current = false; }, 0);
    }
  };

  return (
    <AuthContext.Provider value={{ user, session, loading, signUp, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
