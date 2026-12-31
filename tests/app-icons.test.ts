import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  APP_ICONS,
  DEFAULT_APP_ICON,
  appIconPath,
  installIconPath,
  resolveAppIcon,
  resolveAppIconStyle,
} from "@/lib/app-icons";

describe("resolveAppIcon", () => {
  it("keeps a saved choice", () => {
    expect(resolveAppIcon("wallet")).toBe("wallet");
  });

  it("falls back to the default when nothing valid is saved", () => {
    expect(resolveAppIcon(null)).toBe(DEFAULT_APP_ICON);
    expect(resolveAppIcon("removed-icon")).toBe(DEFAULT_APP_ICON);
  });
});

describe("icon appearance", () => {
  it("matches the iPhone unless always dark was saved", () => {
    expect(resolveAppIconStyle(null)).toBe("auto");
    expect(resolveAppIconStyle("sepia")).toBe("auto");
    expect(resolveAppIconStyle("dark")).toBe("dark");
  });

  it("installs the light image when matching, since iOS makes the dark one from it", () => {
    expect(installIconPath("wallet", "auto")).toBe(appIconPath("wallet", "light"));
    expect(installIconPath("wallet", "dark")).toBe(appIconPath("wallet", "dark"));
  });
});

describe("APP_ICONS", () => {
  it("has light and dark images and sources for every icon", () => {
    for (const { id } of APP_ICONS) {
      for (const variant of ["light", "dark"] as const) {
        expect(existsSync(`public${appIconPath(id, variant)}`), `${id} ${variant}`).toBe(true);
        expect(existsSync(`public/app-icons/${id}-${variant}.svg`), `${id} ${variant}`).toBe(true);
      }
    }
  });
});
