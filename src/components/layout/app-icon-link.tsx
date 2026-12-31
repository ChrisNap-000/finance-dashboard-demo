"use client";

import { useAppIcon } from "@/hooks/use-app-icon";
import { installIconPath } from "@/lib/app-icons";

/**
 * The icon Safari uses for Add to Home Screen, following the Settings choice.
 * React moves the link into <head>. Don't add an app/apple-icon file: Next.js
 * would add a second link that competes with this one.
 */
export function AppIconLink() {
  const { appIcon, iconStyle } = useAppIcon();
  return <link rel="apple-touch-icon" sizes="180x180" href={installIconPath(appIcon, iconStyle)} />;
}
