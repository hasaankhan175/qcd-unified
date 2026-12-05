import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Quality Care Digitizing — Workflow",
  description: "Internal production workflow management system",
};
export const viewport: Viewport = { themeColor: "#0c0e11" };

// Applies the saved theme before first paint (prevents a dark/light flash).
const themeScript = `try{document.documentElement.setAttribute('data-theme',localStorage.getItem('qcd-theme')||'dark')}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark" className="h-full antialiased" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        {/* Optional web fonts; the UI falls back to system fonts if blocked. */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap"
        />
      </head>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
