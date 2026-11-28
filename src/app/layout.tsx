import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import Script from "next/script";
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
      {process.env.NODE_ENV === "development" && (
        <head>
          {/* Старый production service worker может отдавать устаревшие dev-чанки.
              Удаляем только worker и кэши ARCHON до запуска клиентского кода. */}
          <Script id="archon-dev-cache-reset" strategy="beforeInteractive" dangerouslySetInnerHTML={{ __html: `
            (async function () {
              if (!('serviceWorker' in navigator)) return;
              try {
                var controller = navigator.serviceWorker.controller;
                var controlledByArchon = controller && new URL(controller.scriptURL).pathname === '/sw.js';
                var registrations = await navigator.serviceWorker.getRegistrations();
                var ours = registrations.filter(function (registration) {
                  return [registration.active, registration.waiting, registration.installing].some(function (worker) {
                    return worker && new URL(worker.scriptURL).pathname === '/sw.js';
                  });
                });
                var removed = await Promise.all(ours.map(function (registration) { return registration.unregister(); }));
                if ('caches' in window) {
                  var keys = await caches.keys();
                  await Promise.all(keys.filter(function (key) { return key.startsWith('archon-'); }).map(function (key) { return caches.delete(key); }));
                }
                if (controlledByArchon && removed.some(Boolean)) location.reload();
              } catch (error) { console.warn('Не удалось очистить старый кэш ARCHON', error); }
            })();
          ` }} />
        </head>
      )}
      <body className="bg-black text-[#cdd6d0] antialiased">{children}</body>
    </html>
  );
}
