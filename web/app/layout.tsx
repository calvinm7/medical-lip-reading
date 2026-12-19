import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin", "latin-ext"],
  display: "swap",
  variable: "--font-inter",
});

export const metadata: Metadata = {
  title: "Sotto",
  description: "Reads lips at the bedside for patients who cannot speak.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [{ url: "/icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: "/apple-touch-icon.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Sotto",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0b0c0d" },
    { media: "(prefers-color-scheme: light)", color: "#f6f7f8" },
  ],
};

/* Applies the theme before first paint. Dark follows the room:
   auto by default, with a manual override stored on the phone. */
const themeScript = `(function(){try{var m=window.matchMedia("(prefers-color-scheme: dark)");function apply(){var s=localStorage.getItem("theme");var t=(s==="light"||s==="dark")?s:(m.matches?"dark":"light");document.documentElement.setAttribute("data-theme",t)}apply();m.addEventListener("change",apply)}catch(e){}})()`;

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
