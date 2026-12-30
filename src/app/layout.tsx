import type { Metadata } from "next";
import { Inter, Libre_Baskerville } from "next/font/google";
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

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${libreBaskerville.variable} h-full antialiased`}
    >
      <body className="bg-background text-ink flex min-h-full flex-col font-sans">
        {children}
      </body>
    </html>
  );
}
