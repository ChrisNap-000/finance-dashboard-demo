"use client";

import { BellRing, Trash2 } from "lucide-react";
import { useDemo } from "@/components/providers/demo-provider";
import { useNotificationDevices, useNotificationSettings, type NotificationDevice } from "@/hooks/use-notifications";
import { ALERT_TYPES, type NotificationSettings as Settings } from "@/lib/notifications";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SegmentedToggle } from "@/components/ui/segmented-toggle";

const ON_OFF: { value: "off" | "on"; label: string }[] = [
  { value: "off", label: "Off" },
  { value: "on", label: "On" },
];

const formatDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { dateStyle: "medium" });

export function NotificationSettings() {
  const { isDemoMode } = useDemo();
  return (
    <div className="space-y-4">
      {isDemoMode ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Notifications</CardTitle>
            <p className="text-sm text-muted-foreground">
              Demo mode doesn&apos;t send notifications. These are the choices you would have.
            </p>
          </CardHeader>
        </Card>
      ) : (
        <DevicesCard />
      )}
      <AlertsCard />
    </div>
  );
}

function DevicesCard() {
  const { devices, turnOn, remove, sendTest } = useNotificationDevices();
  const { data } = devices;
  const busy = turnOn.isPending || remove.isPending || sendTest.isPending;
  const error = turnOn.error ?? remove.error ?? sendTest.error ?? devices.error;

  function reset() {
    turnOn.reset();
    remove.reset();
    sendTest.reset();
  }
  function handleRemove(device: NotificationDevice) {
    if (!window.confirm(`Stop sending notifications to this ${device.name}?`)) return;
    reset();
    remove.mutate(device);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Notifications</CardTitle>
        <p className="text-xs text-muted-foreground">
          Sent after each bank or investment sync, only when there is something to tell you. They still arrive while you&apos;re signed
          out. If you lose a device, remove it here.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {data && data.devices.length > 0 && (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {data.devices.map((device) => (
              <li key={device.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <div className="min-w-0">
                  <p>
                    {device.name}
                    {device.id === data.thisDevice?.id && " (this device)"}
                  </p>
                  <p className="text-xs text-muted-foreground">Added {formatDay(device.addedAt)}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => {
                      reset();
                      sendTest.mutate(device);
                    }}
                  >
                    Send Test
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove ${device.name}`}
                    disabled={busy}
                    onClick={() => handleRemove(device)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {data && !data.publicKey && (
          <p className="text-sm text-muted-foreground">
            Notifications aren&apos;t set up yet: the VAPID keys are missing on the server.
          </p>
        )}
        {data && !data.supported && (
          <p className="text-sm text-muted-foreground">
            This browser can&apos;t get notifications. On an iPhone, add the app to your Home Screen, then open this
            page there.
          </p>
        )}
        {data?.publicKey && data.supported && !data.thisDevice && (
          <Button
            disabled={busy}
            onClick={() => {
              reset();
              turnOn.mutate(data.publicKey!);
            }}
          >
            <BellRing className="h-4 w-4" />
            {turnOn.isPending ? "Turning on..." : "Turn On for This Device"}
          </Button>
        )}
        {sendTest.isSuccess && <p className="text-sm text-muted-foreground">Sent. It can take a few seconds.</p>}
        {error && <p className="text-sm text-destructive">{error.message}</p>}
      </CardContent>
    </Card>
  );
}

function AlertsCard() {
  const { settings, save } = useNotificationSettings();
  const row = (key: keyof Settings, label: string, description: string) => (
    <li key={key} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <p className="text-sm">{label}</p>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      <div role="group" aria-label={label} className="shrink-0">
        <SegmentedToggle
          options={ON_OFF}
          value={settings.data?.[key] ? "on" : "off"}
          onChange={(value) => save.mutate({ [key]: value === "on" })}
        />
      </div>
    </li>
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">What to Send</CardTitle>
        <p className="text-xs text-muted-foreground">Applies to all of your devices.</p>
      </CardHeader>
      <CardContent className="space-y-3">
        {settings.data && (
          <ul className="divide-y divide-border">
            {ALERT_TYPES.map(({ value, label, description }) => row(value, label, description))}
            {row(
              "show_details",
              "Show names and amounts",
              "Off keeps them out of the message, because anyone can read it on a locked phone."
            )}
          </ul>
        )}
        {(save.error ?? settings.error) && (
          <p className="text-sm text-destructive">
            {save.error ? "Couldn't save your choice. Try again." : "Couldn't load your choices."}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
