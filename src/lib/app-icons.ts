export interface AppIcon {
  /** File name in public/app-icons, which has <id>-light and <id>-dark as .svg sources and -180.png */
  id: string;
  label: string;
}

export const APP_ICONS: AppIcon[] = [
  { id: "dollar-bars", label: "Dollar and bars" },
  { id: "dollar", label: "Dark dollar" },
  { id: "trend", label: "Trend up" },
  { id: "bars", label: "Growth bars" },
  { id: "wallet", label: "Wallet" },
  { id: "piggy", label: "Piggy bank" },
  { id: "card", label: "Credit card" },
  { id: "candles", label: "Candlesticks" },
  { id: "bank", label: "Bank" },
  { id: "calculator", label: "Calculator" },
  { id: "shield", label: "Shield" },
  { id: "sprout", label: "Sprout" },
];

export const DEFAULT_APP_ICON = "dollar-bars";

// iOS gives web apps no way to supply a dark icon. It makes one from the icon
// that was added, by keeping the symbol and replacing the background. So "auto"
// installs the light version, and "dark" installs the dark one for good.
export type AppIconStyle = "auto" | "dark";

/** The saved choice, or the default when nothing valid is saved. */
export function resolveAppIcon(saved: string | null): string {
  return APP_ICONS.some((icon) => icon.id === saved) ? saved! : DEFAULT_APP_ICON;
}

export function resolveAppIconStyle(saved: string | null): AppIconStyle {
  return saved === "dark" ? "dark" : "auto";
}

export function appIconPath(id: string, variant: "light" | "dark"): string {
  return `/app-icons/${id}-${variant}-180.png`;
}

/** The image Safari should use for Add to Home Screen. */
export function installIconPath(id: string, style: AppIconStyle): string {
  return appIconPath(id, style === "dark" ? "dark" : "light");
}
