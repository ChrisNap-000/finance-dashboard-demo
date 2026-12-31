import { useMediaQuery } from "@/hooks/use-media-query";

// Matches the md:pointer-fine: classes: wide enough for the sidebar, with a
// mouse or trackpad. Leaves out a phone turned sideways, which is wide but short.
export function useIsLaptop(): boolean {
  return useMediaQuery("(min-width: 48rem) and (pointer: fine)");
}
