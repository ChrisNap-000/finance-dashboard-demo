import type { MetadataRoute } from "next";

// Lets the site be installed as an app, e.g. Safari's Add to Home Screen.
// iPhones take the icon from AppIconLink, which follows the Settings choice; the icons here are for other devices.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Finance Dashboard",
    short_name: "Finance",
    description: "Personal finance tracking and analytics",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#0D1117",
    theme_color: "#0D1117",
    icons: [
      { src: "/app-icons/dollar-bars-192.png", sizes: "192x192", type: "image/png" },
      { src: "/app-icons/dollar-bars-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
