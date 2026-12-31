import type { Metadata } from "next";
import { Inter, Libre_Baskerville } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getLocale } from "next-intl/server";

import { AppHeader } from "@/components/shell/app-header";
import { BottomTabs } from "@/components/shell/bottom-tabs";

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
  title: { default: "TailorCV", template: "%s · TailorCV" },
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const locale = await getLocale();

  return (
    <html
      lang={locale}
      className={`${inter.variable} ${libreBaskerville.variable} h-full antialiased max-md:scroll-pb-20`}
    >
      <body className="bg-background text-ink flex min-h-full flex-col font-sans">
        <NextIntlClientProvider>
          <AppHeader />
          {/* The bottom padding keeps the fixed tab bar from covering content.
              The max width keeps wide screens to a centred column. */}
          <main className="mx-auto flex w-full max-w-[81rem] flex-1 flex-col pb-20 md:pb-0">
            {children}
          </main>
          <BottomTabs />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
