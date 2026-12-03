import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { cookies } from "next/headers";
import "./globals.css";
import { I18nProvider } from "@/lib/i18n/context";
import { AuthProvider } from "@/lib/auth/auth-context";
import { ToastProvider } from "@/components/ui/toast";
import { ThemeProvider, themeInitScript, type ThemePreference } from "@/lib/theme/theme-context";
import { PwaProvider, installPromptCaptureScript } from "@/components/pwa/pwa-provider";
import { ConnectivityBanner } from "@/components/pwa/connectivity-banner";
import { InstallBanner } from "@/components/pwa/install-banner";
import { SplashScreen, splashInitScript } from "@/components/brand/splash-screen";
import { NavProgress } from "@/components/shell/nav-progress";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://uecdigital.vercel.app";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "UEC — Digital Manager",
    template: "%s · UEC Digital Manager",
  },
  description:
    "Plateforme de management de l'équipe Digital : tâches, projets, réunions, documents, évaluations et performances.",
  applicationName: "UEC Digital Manager",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/brand/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/brand/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [{ url: "/brand/apple-touch-icon.png", sizes: "180x180" }],
  },
  appleWebApp: {
    capable: true,
    title: "UEC Digital",
    statusBarStyle: "black-translucent",
  },
  formatDetection: { telephone: false },
  openGraph: {
    type: "website",
    siteName: "UEC Digital Manager",
    title: "UEC — Digital Manager",
    description: "Tâches, réunions, validations et performance de l'équipe Digital de l'UEC.",
    images: [{ url: "/brand/og.png", width: 1200, height: 630, alt: "UEC Digital Manager" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#CC0F18",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const cookieStore = await cookies();
  const stored = cookieStore.get("uec_theme")?.value;
  const initialTheme: ThemePreference =
    stored === "light" || stored === "system" || stored === "dark" ? stored : "light";

  return (
    <html lang="fr" dir="ltr" className={initialTheme === "light" ? "light" : "dark"} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        <script dangerouslySetInnerHTML={{ __html: installPromptCaptureScript }} />
        <script dangerouslySetInnerHTML={{ __html: splashInitScript }} />
      </head>
      <body className="bg-uec-bg text-uec-text min-h-screen antialiased">
        <ThemeProvider initialTheme={initialTheme}>
          <I18nProvider>
            <PwaProvider>
              <AuthProvider>
                <ToastProvider>
                  <Suspense fallback={null}>
                    <NavProgress />
                  </Suspense>
                  <ConnectivityBanner />
                  {children}
                  <InstallBanner />
                  <SplashScreen />
                </ToastProvider>
              </AuthProvider>
            </PwaProvider>
          </I18nProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
