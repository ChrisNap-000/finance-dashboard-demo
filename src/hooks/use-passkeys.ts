import type { PasskeyListItem } from "@supabase/supabase-js";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useDemo } from "@/components/providers/demo-provider";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

const KEY = ["passkeys"];

/** The account's passkeys. Demo mode has no account, so it loads nothing. */
export function usePasskeys() {
  const { isDemoMode, demoReady } = useDemo();
  const queryClient = useQueryClient();
  const onSuccess = () => queryClient.invalidateQueries({ queryKey: KEY });

  const passkeys = useQuery({
    queryKey: KEY,
    enabled: demoReady && !isDemoMode,
    retry: false,
    queryFn: async (): Promise<PasskeyListItem[]> => {
      const { data, error } = await getSupabaseBrowserClient().auth.passkey.list();
      if (error) throw error;
      return data ?? [];
    },
  });

  const addPasskey = useMutation({
    mutationFn: async () => {
      const { error } = await getSupabaseBrowserClient().auth.registerPasskey();
      if (error) throw error;
    },
    onSuccess,
  });

  const removePasskey = useMutation({
    mutationFn: async (passkeyId: string) => {
      const { error } = await getSupabaseBrowserClient().auth.passkey.delete({ passkeyId });
      if (error) throw error;
    },
    onSuccess,
  });

  return { passkeys, addPasskey, removePasskey };
}
