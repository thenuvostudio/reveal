import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Reveal",
  description: "Review your Readmoo book highlights, one quote at a time. 一次一則，重溫你的 Readmoo 劃線。",
  icons: { icon: "./icon.svg" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

/** The app loads nothing from other sites, so the page may only use its own files plus inlined images
 *  (uploaded backgrounds, cursors). Even if a crafted backup got content past validateLib, it could not
 *  load outside resources or send highlights anywhere. Scripts and styles must allow 'unsafe-inline':
 *  Next's static export writes its start-up data inline, and React sets inline styles.
 *  Only in the build: the dev server needs eval and a live-reload connection. */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join("; ");

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>{process.env.NODE_ENV === "production" && <meta httpEquiv="Content-Security-Policy" content={CSP} />}</head>
      <body>{children}</body>
    </html>
  );
}
