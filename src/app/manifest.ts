import type { MetadataRoute } from "next";

// Icons are generated from public/brand/vilambu-mark.svg by `npm run icons`.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Vilambu — വിളമ്പ്",
    short_name: "Vilambu",
    description: "Fill your catering crew from one WhatsApp link.",
    start_url: "/me",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#fbf8f1",
    theme_color: "#1d5a33",
    lang: "ml",
    categories: ["business", "productivity"],
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
