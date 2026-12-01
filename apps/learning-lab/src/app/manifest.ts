import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Learning Lab · ABDF", short_name: "Learning Lab",
    description: "Aprendizaje de inglés individual basado en evidencia.",
    start_url: "/", display: "standalone", background_color: "#f4f4f0",
    theme_color: "#142b36", orientation: "portrait",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
