import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BLOCK OR CHAOS — Minecraft Live Polls",
  description: "Votaciones en tiempo real para eventos de Minecraft."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
