import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ARTEMLINK STUDIO — Сведение и дистрибуция",
  description: "Сведение, мастеринг и музыкальная дистрибуция. Заказы, файлы и договоры в одном месте."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ru"><body>{children}</body></html>;
}