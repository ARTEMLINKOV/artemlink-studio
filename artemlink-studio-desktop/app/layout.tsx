import type { Metadata } from "next";
import "./globals.css";

// Nonce-based CSP is injected by middleware per request.
// Static prerendering omits the nonce from Next.js script tags,
// causing browsers to block hydration and all client-side interactions.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "ARTEMLINK STUDIO — Сведение и дистрибуция",
  description: "Сведение, мастеринг и музыкальная дистрибуция. Заказы, файлы и договоры в одном месте.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "ARTEMLINK STUDIO", statusBarStyle: "black-translucent" }
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ru"><body>{children}</body></html>;
}
