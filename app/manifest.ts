import type { MetadataRoute } from "next";

/**
 * Web App Manifest: lets Chrome / Edge / Android / iOS install Digital Manager
 * as an app that opens in its own full-screen window (no browser bar).
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "UEC — Digital Manager",
    short_name: "UEC Digital",
    description:
      "Gestion de l'équipe Digital de l'UEC : tâches, Kanban, réunions, validations, documents et performance.",
    lang: "fr",
    dir: "auto",
    start_url: "/dashboard?source=pwa",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    orientation: "any",
    background_color: "#CC0F18",
    theme_color: "#CC0F18",
    categories: ["productivity", "business"],
    // Lets the site detect that the app is already installed (navigator.getInstalledRelatedApps)
    // Relative URL → resolved against the manifest, so it matches any domain the app is served on
    // (digital.ueclubistes.tn, uecdigital.vercel.app…)
    related_applications: [{ platform: "webapp", url: "/manifest.webmanifest" }],
    prefer_related_applications: false,
    icons: [
      { src: "/brand/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/brand/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/brand/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/brand/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Mes tâches", short_name: "Tâches", url: "/dashboard/tasks", icons: [{ src: "/brand/icon-192.png", sizes: "192x192" }] },
      { name: "Réunions", url: "/dashboard/meetings", icons: [{ src: "/brand/icon-192.png", sizes: "192x192" }] },
      { name: "Nouvelle tâche", url: "/dashboard/tasks?new=1", icons: [{ src: "/brand/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
