import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "ARCHON — RPG от первого лица · плотный постапокалипсис",
  description:
    "ARCHON — научно-фантастическая RPG от первого лица: процедурные поселения, ветвящиеся квесты, честная физика Rapier3D, кинематографичная постобработка и зал славы.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = {
  themeColor: "#0a0c0b",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru">
      <body className="bg-black text-[#cdd6d0] antialiased">{children}</body>
    </html>
  );
}
