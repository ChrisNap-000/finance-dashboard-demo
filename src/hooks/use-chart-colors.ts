"use client";

import { useTheme } from "next-themes";

export interface ChartColors {
  text: string;
  grid: string;
  tooltipBg: string;
  tooltipBorder: string;
  green: string;
  red: string;
  blue: string;
  orange: string;
  categorical: string[];
  otherGray: string;
}

// Categorical slot order is the CVD-safety mechanism (fixed order, never cycled).
const CATEGORICAL_DARK = [
  "#3987e5", // blue
  "#199e70", // aqua
  "#c98500", // yellow
  "#008300", // green
  "#9085e9", // violet
  "#e66767", // red
  "#d55181", // magenta
  "#d95926", // orange
];

const CATEGORICAL_LIGHT = [
  "#2a78d6", // blue
  "#1baf7a", // aqua
  "#eda100", // yellow
  "#008300", // green
  "#4a3aa7", // violet
  "#e34948", // red
  "#e87ba4", // magenta
  "#eb6834", // orange
];

const DARK: ChartColors = {
  text: "#C9D1D9",
  grid: "#30363D",
  tooltipBg: "#161B22",
  tooltipBorder: "#30363D",
  green: "#10b981",
  red: "#f85149",
  blue: "#3b82f6",
  orange: "#f59e0b",
  categorical: CATEGORICAL_DARK,
  otherGray: "#383835",
};

const LIGHT: ChartColors = {
  text: "#374151",
  grid: "#e5e7eb",
  tooltipBg: "#ffffff",
  tooltipBorder: "#e5e7eb",
  green: "#16a34a",
  red: "#dc2626",
  blue: "#2563eb",
  orange: "#d97706",
  categorical: CATEGORICAL_LIGHT,
  otherGray: "#c3c2b7",
};

// Dark until the theme is known (resolvedTheme is undefined on the server).
export function useChartColors(): ChartColors {
  const { resolvedTheme } = useTheme();
  return resolvedTheme === "light" ? LIGHT : DARK;
}
