import type { Metadata, Viewport } from "next";
import "./globals.css";
import { PwaRegister } from "@/components/pwa-register";
export const metadata: Metadata = {
  title: "e-ERP | Business Management",
  description: "Integrated ERP SaaS for retail, wholesale and production",
  manifest: "/manifest.webmanifest"
};
export const viewport: Viewport = { themeColor: "#0f172a", width: "device-width", initialScale: 1 };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="id"><body><PwaRegister />{children}</body></html>;
}
