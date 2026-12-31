"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/components/providers/auth-provider";
import { useDemo } from "@/components/providers/demo-provider";
import { demoNotificationSettings } from "@/lib/demo-notifications";
import type { NotificationSettings } from "@/lib/notifications";
import { currentEndpoint, pushSupported, subscribe, unsubscribe } from "@/lib/push-client";
import { fetchNotificationSettings, saveNotificationSettings } from "@/lib/queries/notification-settings";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

const DEVICES_KEY = ["notificationDevices"];

export interface NotificationDevice {
  id: number;
  endpoint: string;
  name: string;
  addedAt: string;
}

async function call(path: string, options?: RequestInit) {
  const response = await fetch(`/api/notifications/${path}`, options);
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error(result?.error ?? "Something went wrong. Try again.");
  return result;
}

const postJson = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

/** Which alerts are on. In demo mode the switches work but nothing is saved. */
export function useNotificationSettings() {
  const { isDemoMode, demoReady } = useDemo();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const key = ["notificationSettings", isDemoMode];

  const settings = useQuery({
    queryKey: key,
    enabled: demoReady,
    queryFn: () =>
      isDemoMode ? demoNotificationSettings() : fetchNotificationSettings(getSupabaseBrowserClient()),
  });

  const save = useMutation({
    mutationFn: async (changes: Partial<NotificationSettings>) => {
      if (isDemoMode) return;
      if (!user) throw new Error("Sign in first.");
      await saveNotificationSettings(getSupabaseBrowserClient(), user.id, changes);
    },
    // Move the switch right away, and back if saving fails
    onMutate: async (changes) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<NotificationSettings>(key);
      if (previous) queryClient.setQueryData(key, { ...previous, ...changes });
      return { previous };
    },
    onError: (_error, _changes, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
    },
    onSettled: () => {
      if (!isDemoMode) queryClient.invalidateQueries({ queryKey: key });
    },
  });

  return { settings, save };
}

/** The devices that get notifications, and whether this is one of them. */
export function useNotificationDevices() {
  const { isDemoMode, demoReady } = useDemo();
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: DEVICES_KEY });

  const devices = useQuery({
    queryKey: DEVICES_KEY,
    enabled: demoReady && !isDemoMode,
    retry: false,
    queryFn: async () => {
      const [{ publicKey, devices }, endpoint] = await Promise.all([
        call("devices") as Promise<{ publicKey: string | null; devices: NotificationDevice[] }>,
        currentEndpoint(),
      ]);
      return {
        supported: pushSupported(),
        publicKey,
        devices,
        thisDevice: devices.find((d) => d.endpoint === endpoint) ?? null,
      };
    },
  });

  const turnOn = useMutation({
    mutationFn: async (publicKey: string) => {
      const subscription = await subscribe(publicKey);
      try {
        await call("devices", postJson(subscription));
      } catch (error) {
        await unsubscribe();
        throw error;
      }
    },
    onSettled: refresh,
  });

  const remove = useMutation({
    mutationFn: async (device: NotificationDevice) => {
      await call(`devices?id=${device.id}`, { method: "DELETE" });
      if (device.endpoint === (await currentEndpoint())) await unsubscribe();
    },
    onSettled: refresh,
  });

  const sendTest = useMutation({
    mutationFn: (device: NotificationDevice) => call("test", postJson({ id: device.id })),
    onError: refresh,
  });

  return { devices, turnOn, remove, sendTest };
}
