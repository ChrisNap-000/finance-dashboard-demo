"use client";

import { useState } from "react";
import { ScanFace, Trash2 } from "lucide-react";
import { useDemo } from "@/components/providers/demo-provider";
import { useIsIphone } from "@/hooks/use-is-iphone";
import { useDeviceLock } from "@/hooks/use-device-lock";
import { usePasskeys } from "@/hooks/use-passkeys";
import { passkeyErrorMessage } from "@/lib/passkey-errors";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SegmentedToggle } from "@/components/ui/segmented-toggle";

const LOCK_OPTIONS: { value: "off" | "on"; label: string }[] = [
  { value: "off", label: "Off" },
  { value: "on", label: "On" },
];

const formatDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { dateStyle: "medium" });

export function SecuritySettings() {
  const { isDemoMode } = useDemo();

  if (isDemoMode) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Sign-In &amp; Security</CardTitle>
          <p className="text-sm text-muted-foreground">Demo mode has no account, so there is nothing to set here.</p>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <FaceIdCard />
      <DeviceLockCard />
      <OtherDevicesCard />
    </div>
  );
}

// Websites can only use Face ID through a passkey, so that is what Supabase stores
function FaceIdCard() {
  const isIphone = useIsIphone();
  const { passkeys, addPasskey, removePasskey } = usePasskeys();
  const error = addPasskey.error ?? removePasskey.error ?? passkeys.error;
  const busy = addPasskey.isPending || removePasskey.isPending;

  function add() {
    removePasskey.reset();
    addPasskey.mutate();
  }
  function remove(id: string) {
    if (!window.confirm("Remove Face ID sign-in? You'll need your password and 6-digit code until you set it up again.")) return;
    addPasskey.reset();
    removePasskey.mutate(id);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Face ID Sign-In</CardTitle>
        <p className="text-xs text-muted-foreground">
          {isIphone
            ? "Sign in with Face ID instead of your password and 6-digit code. Your password still works."
            : "Set this up on your iPhone, in the home screen app. If you lose your phone, you can remove it here."}
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {passkeys.data && passkeys.data.length > 0 && (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {passkeys.data.map((passkey) => (
              <li key={passkey.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <div className="min-w-0">
                  <p>Face ID</p>
                  <p className="text-xs text-muted-foreground">
                    Added {formatDay(passkey.created_at)}
                    {passkey.last_used_at && `, last used ${formatDay(passkey.last_used_at)}`}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Remove Face ID"
                  disabled={busy}
                  onClick={() => remove(passkey.id)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}
        {isIphone && (
          <Button onClick={add} disabled={busy}>
            <ScanFace className="h-4 w-4" />
            {addPasskey.isPending ? "Waiting for Face ID..." : "Set Up Face ID"}
          </Button>
        )}
        {error && <p className="text-sm text-destructive">{passkeyErrorMessage(error)}</p>}
      </CardContent>
    </Card>
  );
}

function DeviceLockCard() {
  const { lockEnabled, setLockEnabled } = useDeviceLock();
  const [blocked, setBlocked] = useState(false);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Require Sign-In on This Device</CardTitle>
        <p className="text-xs text-muted-foreground">
          Signs this device out each time you open the app, and after 5 minutes in the background. Your other devices
          aren&apos;t affected.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        <SegmentedToggle
          options={LOCK_OPTIONS}
          value={lockEnabled ? "on" : "off"}
          onChange={(value) => setBlocked(!setLockEnabled(value === "on"))}
        />
        {blocked && (
          <p className="text-sm text-destructive">This browser blocks saved settings, so the choice couldn&apos;t be saved.</p>
        )}
        <p className="text-xs text-muted-foreground">
          On an iPhone, turn this on inside the home screen app. Safari keeps its own separate setting.
        </p>
      </CardContent>
    </Card>
  );
}

function OtherDevicesCard() {
  const [status, setStatus] = useState<"idle" | "busy" | "done" | "failed">("idle");

  async function signOutOthers() {
    setStatus("busy");
    const { error } = await getSupabaseBrowserClient().auth.signOut({ scope: "others" });
    setStatus(error ? "failed" : "done");
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Lost a Device?</CardTitle>
        <p className="text-xs text-muted-foreground">
          Signs out every device except this one. A device that is open right now can keep working for up to an hour.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        <Button variant="outline" onClick={signOutOthers} disabled={status === "busy"}>
          {status === "busy" ? "Signing out..." : "Sign Out Other Devices"}
        </Button>
        {status === "done" && <p className="text-sm text-muted-foreground">Your other devices are signed out.</p>}
        {status === "failed" && (
          <p className="text-sm text-destructive">Couldn&apos;t sign out your other devices. Try again.</p>
        )}
      </CardContent>
    </Card>
  );
}
