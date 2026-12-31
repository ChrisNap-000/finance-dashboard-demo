import { useMutation } from "@tanstack/react-query";
import type { Feedback } from "@/lib/feedback";

export function useSendFeedback() {
  return useMutation({
    mutationFn: async (feedback: Feedback): Promise<{ number: number; url: string }> => {
      const response = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(feedback),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.url) {
        throw new Error(result?.error ?? "Couldn't send your feedback. Try again.");
      }
      return result;
    },
  });
}
