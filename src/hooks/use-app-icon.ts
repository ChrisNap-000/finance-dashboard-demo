import { useSyncExternalStore } from "react";
import {
  DEFAULT_APP_ICON,
  resolveAppIcon,
  resolveAppIconStyle,
  type AppIconStyle,
} from "@/lib/app-icons";

// Saved per browser: the icon only matters to the browser that adds the app to
// a home screen.
const ICON_KEY = "app-icon";
const STYLE_KEY = "app-icon-style";
const listeners = new Set<() => void>();
// Used when the browser blocks storage, so a choice still works until reload
const unsaved = new Map<string, string>();

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

function read(key: string): string | null {
  try {
    return unsaved.get(key) ?? localStorage.getItem(key);
  } catch {
    return unsaved.get(key) ?? null;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
    unsaved.delete(key);
  } catch {
    unsaved.set(key, value);
  }
  listeners.forEach((notify) => notify());
}

const setAppIcon = (id: string) => write(ICON_KEY, id);
const setIconStyle = (style: AppIconStyle) => write(STYLE_KEY, style);

export function useAppIcon() {
  const appIcon = useSyncExternalStore(
    subscribe,
    () => resolveAppIcon(read(ICON_KEY)),
    () => DEFAULT_APP_ICON
  );
  const iconStyle = useSyncExternalStore(
    subscribe,
    () => resolveAppIconStyle(read(STYLE_KEY)),
    () => "auto" as const
  );
  return { appIcon, setAppIcon, iconStyle, setIconStyle };
}
