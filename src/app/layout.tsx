import type { Metadata } from "next";
import { Inter, Libre_Baskerville } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getLocale } from "next-intl/server";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

// Logo only.
const libreBaskerville = Libre_Baskerville({
  variable: "--font-libre-baskerville",
  weight: "700",
  style: "italic",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "TailorCV",
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const locale = await getLocale();

  return (
    <html
      lang={locale}
      className={`${inter.variable} ${libreBaskerville.variable} h-full antialiased`}
    >
      <body className="bg-background text-ink flex min-h-full flex-col font-sans">
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
      </body>
    </html>
  );
}
