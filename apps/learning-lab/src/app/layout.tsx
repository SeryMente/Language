import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ServiceWorkerRegister } from "./sw-register";
export const metadata: Metadata = {
  title: "ABDF Language Lab",
  description: "Aprendizaje de idiomas basado en evidencia y progreso medible.",
  applicationName: "ABDF Language Lab",
  manifest: "/manifest.webmanifest",
  icons: { icon: [{ url: "/abdf/favicon.svg", type: "image/svg+xml" }, { url: "/abdf/favicon-32.png", sizes: "32x32" }], apple: "/abdf/apple-touch-icon.png" },
};
export const viewport: Viewport = {
  width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#142B45",
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="es"><body><ServiceWorkerRegister />{children}</body></html>;
}
