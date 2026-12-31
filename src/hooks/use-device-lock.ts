import { useSyncExternalStore } from "react";
import { isLockEnabled, setLockEnabled, subscribeToLock } from "@/lib/device-lock";

export function useDeviceLock() {
  const lockEnabled = useSyncExternalStore(subscribeToLock, isLockEnabled, () => false);
  return { lockEnabled, setLockEnabled };
}
