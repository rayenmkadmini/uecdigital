import type { Metadata } from "next";
import { cookies } from "next/headers";
import "./globals.css";
import { I18nProvider } from "@/lib/i18n/context";
import { AuthProvider } from "@/lib/auth/auth-context";
import { ToastProvider } from "@/components/ui/toast";
import { ThemeProvider, themeInitScript, type ThemePreference } from "@/lib/theme/theme-context";

export const metadata: Metadata = {
  title: "UEC — Digital Manager | Espace Digital",
  description:
    "Plateforme de management de l'équipe Digital : tâches, projets, réunions, documents, évaluations et performances.",
  icons: {
    icon: "/assets/favicon-64.png",
    apple: "/assets/apple-touch-icon.png",
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const cookieStore = await cookies();
  const stored = cookieStore.get("uec_theme")?.value;
  const initialTheme: ThemePreference =
    stored === "light" || stored === "system" || stored === "dark" ? stored : "dark";

  return (
    <html lang="fr" dir="ltr" className={initialTheme === "light" ? "light" : "dark"} suppressHydrationWarning>
      <head>
        <link rel="icon" href="/assets/favicon-64.png" sizes="any" />
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="bg-uec-bg text-uec-text min-h-screen antialiased">
        <ThemeProvider initialTheme={initialTheme}>
          <I18nProvider>
            <AuthProvider>
              <ToastProvider>{children}</ToastProvider>
            </AuthProvider>
          </I18nProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
