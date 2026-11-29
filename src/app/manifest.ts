import type { MetadataRoute } from "next";

// Icons (public/icon-192.png, icon-512.png) to be added by the design agent.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Vilambu",
    short_name: "Vilambu",
    description: "Fill your catering crew from one WhatsApp link.",
    start_url: "/me",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    lang: "ml",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
