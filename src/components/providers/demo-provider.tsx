"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { IS_SHOWCASE } from "@/lib/showcase";

interface DemoState {
  isDemoMode: boolean;
  demoReady: boolean;
  /** False in the showcase, which has nothing but sample data. */
  canExitDemo: boolean;
  enterDemoMode: () => void;
  exitDemoMode: () => void;
}

const DemoContext = createContext<DemoState | null>(null);

export function DemoProvider({ children }: { children: React.ReactNode }) {
  const [isDemoMode, setIsDemoMode] = useState(IS_SHOWCASE);
  const [demoReady, setDemoReady] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const stored = sessionStorage.getItem("demo_mode");
    if (stored === "true") {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage only exists in the browser; demoReady tells queries when this has run
      setIsDemoMode(true);
    }
    setDemoReady(true);
  }, []);

  const enterDemoMode = useCallback(() => {
    setIsDemoMode(true);
    sessionStorage.setItem("demo_mode", "true");
    document.cookie = "demo_mode=true; path=/; samesite=lax";
    router.push("/dashboard");
  }, [router]);

  const exitDemoMode = useCallback(() => {
    setIsDemoMode(false);
    sessionStorage.removeItem("demo_mode");
    document.cookie = "demo_mode=; path=/; max-age=0";
    router.push("/login");
  }, [router]);

  return (
    <DemoContext.Provider value={{ isDemoMode, demoReady, canExitDemo: !IS_SHOWCASE, enterDemoMode, exitDemoMode }}>
      {children}
    </DemoContext.Provider>
  );
}

export function useDemo() {
  const context = useContext(DemoContext);
  if (!context) {
    throw new Error("useDemo must be used within a DemoProvider");
  }
  return context;
}
