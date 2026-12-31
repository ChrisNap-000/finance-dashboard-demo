"use client";

import { createContext, useCallback, useContext, useSyncExternalStore } from "react";

// App-wide "Include pending" preference. Every data hook reads it and passes
// p_include_pending to its RPC, so reports, balances, and loans all agree.
// Off by default: pending amounts can still change (tips, gas holds) or drop.

const STORAGE_KEY = "include_pending";

interface PendingState {
  includePending: boolean;
  setIncludePending: (value: boolean) => void;
}

const PendingContext = createContext<PendingState | null>(null);

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Keeps other tabs in step when the toggle changes in one of them.
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

// Fallback for when storage is blocked (private window), so the toggle still
// works for the session even though it won't persist.
let memoryValue = false;

function readStored(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === "true";
  } catch {
    return memoryValue;
  }
}

export function PendingProvider({ children }: { children: React.ReactNode }) {
  // Server render and first hydration always see false, then the stored
  // value takes over, so there's no hydration mismatch.
  const includePending = useSyncExternalStore(subscribe, readStored, () => false);

  const setIncludePending = useCallback((value: boolean) => {
    memoryValue = value;
    try {
      localStorage.setItem(STORAGE_KEY, String(value));
    } catch {
      // Storage blocked; memoryValue carries it for this session.
    }
    listeners.forEach((l) => l());
  }, []);

  return (
    <PendingContext.Provider value={{ includePending, setIncludePending }}>
      {children}
    </PendingContext.Provider>
  );
}

export function usePendingPreference() {
  const context = useContext(PendingContext);
  if (!context) {
    throw new Error("usePendingPreference must be used within a PendingProvider");
  }
  return context;
}
