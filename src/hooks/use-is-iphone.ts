import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/** Whether this is an iPhone, for Face ID. False on the server and the first paint. */
export function useIsIphone(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => /iPhone/.test(navigator.userAgent),
    () => false
  );
}
