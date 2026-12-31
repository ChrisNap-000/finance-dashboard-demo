"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { signOutThisDevice } from "@/lib/supabase/sign-out";
import { markSignedIn } from "@/lib/device-lock";
import { clearSavedChats } from "@/lib/saved-chats";
import type { User, Session } from "@supabase/supabase-js";

interface SignInResult {
  mfaRequired: boolean;
  mfaEnrollRequired: boolean;
}

interface AuthState {
  user: User | null;
  session: Session | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  mfaPending: boolean;
  mfaEnrollPending: boolean;
  signIn: (email: string, password: string) => Promise<SignInResult>;
  signInWithPasskey: () => Promise<void>;
  verifyMfa: (code: string) => Promise<void>;
  signOut: () => Promise<void>;
  setMfaEnrollPending: (v: boolean) => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [mfaPending, setMfaPending] = useState(false);
  const [mfaEnrollPending, setMfaEnrollPending] = useState(false);

  const supabase = getSupabaseBrowserClient();

  useEffect(() => {
    async function initSession() {
      const { data } = await supabase.auth.getSession();
      setSession(data.session);
      setUser(data.session?.user ?? null);
      setIsLoading(false);
    }
    initSession();

    const { data: authListener } = supabase.auth.onAuthStateChange(
      (event: string, newSession: Session | null) => {
        // Also covers a session that expired or was signed out from another device
        if (event === "SIGNED_OUT") clearSavedChats();
        setSession(newSession);
        setUser(newSession?.user ?? null);
      }
    );

    return () => authListener.subscription.unsubscribe();
  }, [supabase]);

  const signIn = useCallback(
    async (email: string, password: string): Promise<SignInResult> => {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (error) throw error;

      const { data: factorsData } =
        await supabase.auth.mfa.listFactors();
      const totpFactors = factorsData?.totp ?? [];

      if (totpFactors.length > 0) {
        setMfaPending(true);
        return { mfaRequired: true, mfaEnrollRequired: false };
      }

      // No TOTP enrolled — redirect to enrollment
      setMfaEnrollPending(true);
      return { mfaRequired: false, mfaEnrollRequired: true };
    },
    [supabase]
  );

  // Face ID or another passkey replaces both the password and the code
  const signInWithPasskey = useCallback(async () => {
    const { error } = await supabase.auth.signInWithPasskey();
    if (error) throw error;
    markSignedIn();
    setMfaPending(false);
    setMfaEnrollPending(false);
  }, [supabase]);

  const verifyMfa = useCallback(
    async (code: string) => {
      const { data: factorsData } =
        await supabase.auth.mfa.listFactors();
      const totpFactors = factorsData?.totp ?? [];

      if (totpFactors.length === 0) {
        throw new Error("No TOTP factor found.");
      }

      const factor = totpFactors[0];
      const { data: challengeData, error: challengeError } =
        await supabase.auth.mfa.challenge({ factorId: factor.id });
      if (challengeError) throw challengeError;

      const { error: verifyError } = await supabase.auth.mfa.verify({
        factorId: factor.id,
        challengeId: challengeData.id,
        code,
      });
      if (verifyError) throw verifyError;

      markSignedIn();
      setMfaPending(false);
      setMfaEnrollPending(false);
      const { data } = await supabase.auth.getSession();
      setSession(data.session);
      setUser(data.session?.user ?? null);
    },
    [supabase]
  );

  const signOut = useCallback(async () => {
    await signOutThisDevice();
    setUser(null);
    setSession(null);
    setMfaPending(false);
    setMfaEnrollPending(false);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        isAuthenticated: !!session && !mfaPending && !mfaEnrollPending,
        isLoading,
        mfaPending,
        mfaEnrollPending,
        signIn,
        signInWithPasskey,
        verifyMfa,
        signOut,
        setMfaEnrollPending,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
