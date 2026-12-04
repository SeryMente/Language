import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/", name: "ABDF Language Lab", short_name: "ABDF", lang: "es",
    description: "Aprendizaje de idiomas basado en evidencia y progreso medible.",
    start_url: "/", scope: "/", display: "standalone",
    background_color: "#F8F7F2", theme_color: "#2449B4",
    icons: [
      { src: "/abdf/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/abdf/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/abdf/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}