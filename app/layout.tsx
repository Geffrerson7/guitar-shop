import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import ThemeScript from "@/components/ThemeScript";
import { bodoniModa, inter } from "@/lib/fonts";
import { siteConfig, siteUrl } from "@/lib/site";
import { shareImage } from "@/lib/seo";
import "./globals.css";

// Metadatos comunes. Cada página aporta su título, descripción y canonical con
// `pageMetadata` (lib/seo.ts). Los iconos salen de los archivos de convención
// de app/ (icon.svg, apple-icon.png). Estos valores cubren las rutas sin
// metadatos propios, como la 404.
export const metadata: Metadata = {
  metadataBase: siteUrl,
  title: {
    default: `${siteConfig.name} — ${siteConfig.tagline}`,
    template: `%s — ${siteConfig.name}`,
  },
  description: siteConfig.description,
  applicationName: siteConfig.name,
  openGraph: {
    type: "website",
    locale: siteConfig.locale,
    siteName: siteConfig.name,
    images: [shareImage],
  },
  twitter: { card: "summary_large_image", images: [shareImage] },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: siteConfig.themeColor,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="es"
      suppressHydrationWarning
      data-scroll-behavior="smooth"
      className={`${bodoniModa.variable} ${inter.variable}`}
    >
      <head>
        <ThemeScript />
      </head>
      <body>
        {/* Sin JavaScript el reveal on scroll no se activa: el contenido
            renderizado en servidor debe verse igualmente. */}
        <noscript>
          <style>
            {"[data-reveal]{opacity:1!important;transform:none!important}"}
          </style>
        </noscript>
        {children}
      </body>
    </html>
  );
}
