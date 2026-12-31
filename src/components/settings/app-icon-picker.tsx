"use client";

import Image from "next/image";
import { Check, Info } from "lucide-react";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useAppIcon } from "@/hooks/use-app-icon";
import { APP_ICONS, appIconPath, type AppIconStyle } from "@/lib/app-icons";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SegmentedToggle } from "@/components/ui/segmented-toggle";

const STYLE_OPTIONS: { value: AppIconStyle; label: string }[] = [
  { value: "auto", label: "Match iPhone" },
  { value: "dark", label: "Always dark" },
];

export function AppIconPicker() {
  const { appIcon, setAppIcon, iconStyle, setIconStyle } = useAppIcon();
  // True when opened from the home screen rather than in a browser tab
  const installed = useMediaQuery("(display-mode: standalone)");

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Home Screen Icon</CardTitle>
        <p className="text-xs text-muted-foreground">
          The icon your iPhone uses when you add this app to your home screen, in light and dark.
        </p>
      </CardHeader>
      <CardContent className="space-y-5">
        {installed && (
          <div className="flex gap-3 rounded-lg border border-finance-blue/30 bg-finance-blue/10 p-3 text-sm">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-finance-blue" />
            <p>
              You&apos;re in the home screen app, which can&apos;t change its own icon. Open the site in Safari and
              choose your icon there.
            </p>
          </div>
        )}

        <div role="radiogroup" aria-label="Home screen icon" className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
          {APP_ICONS.map((icon) => {
            const selected = icon.id === appIcon;
            return (
              <label
                key={icon.id}
                className={cn(
                  "relative flex cursor-pointer flex-col items-center gap-2 rounded-xl border p-3 text-center text-xs transition-colors has-focus-visible:ring-2 has-focus-visible:ring-ring",
                  selected ? "border-primary bg-primary/10" : "border-border hover:bg-accent"
                )}
              >
                <input
                  type="radio"
                  name="app-icon"
                  value={icon.id}
                  checked={selected}
                  onChange={() => setAppIcon(icon.id)}
                  className="sr-only"
                />
                <span className="flex gap-2">
                  {(["light", "dark"] as const).map((variant) => (
                    // Rounded and outlined here to match how iOS shows it
                    <Image
                      key={variant}
                      src={appIconPath(icon.id, variant)}
                      alt=""
                      width={60}
                      height={60}
                      unoptimized
                      className="rounded-[22.5%] ring-1 ring-foreground/10"
                    />
                  ))}
                </span>
                {icon.label}
                {selected && (
                  <span className="absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                    <Check className="h-3 w-3" />
                  </span>
                )}
              </label>
            );
          })}
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium">Appearance</p>
          <SegmentedToggle options={STYLE_OPTIONS} value={iconStyle} onChange={setIconStyle} />
          <p className="text-xs text-muted-foreground">
            {iconStyle === "auto"
              ? "Adds the light icon. Your iPhone makes its own dark version from it, so dark mode may look a little different from the preview. For it to switch, your Home Screen icons need to be set to Automatic (touch and hold the Home Screen, then Edit, Customize)."
              : "Adds the dark icon exactly as shown. It stays dark when your iPhone is in light mode."}
          </p>
        </div>

        <div className="space-y-2 text-sm">
          <p className="font-medium">To use it on your iPhone</p>
          <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
            <li>Open this page in Safari on your iPhone and choose an icon and appearance.</li>
            <li>If the app is already on your home screen, delete it there first. Your data isn&apos;t affected.</li>
            <li>In Safari, tap Share, then Add to Home Screen.</li>
          </ol>
          <p className="text-xs text-muted-foreground">
            iPhones save the icon when the app is added, so a new choice only shows after adding it again. You&apos;ll
            log in once in the new app.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
