import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Raasta",
  description: "Transport guide for Kolkata with India-wide baseline estimates.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
