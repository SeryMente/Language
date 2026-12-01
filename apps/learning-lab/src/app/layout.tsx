import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ServiceWorkerRegister } from "./sw-register";
export const metadata: Metadata = {
  title: "Learning Lab · ABDF",
  description: "Servicio individual de inglés basado en evidencia y progreso medible.",
  applicationName: "Learning Lab",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg" },
};
export const viewport: Viewport = {
  width: "device-width", initialScale: 1, maximumScale: 1, viewportFit: "cover", themeColor: "#142b36",
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="es"><body><ServiceWorkerRegister />{children}</body></html>;
}
