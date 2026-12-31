import { useMediaQuery } from "@/hooks/use-media-query";

// Same cutoff as Tailwind's max-sm. Only for things CSS can't reach, like chart
// axis sizes; use max-sm: classes for layout.
export function useIsPhone(): boolean {
  return useMediaQuery("(max-width: 639.98px)");
}
