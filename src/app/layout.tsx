import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "WAIGD — Kyoto · Osaka · Nara · Nagoya Live Itinerary",
  description:
    "Dynamic, live multi-city travel itinerary and interactive map for Kyoto, Osaka, Nara, and Nagoya with additive DOCX/CSV location uploads.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased overflow-hidden">{children}</body>
    </html>
  );
}
