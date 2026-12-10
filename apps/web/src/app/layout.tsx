import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({ variable: "--font-jakarta", subsets: ["latin"] });

export const metadata: Metadata = {
  // Le template s'applique aux segments enfants ; la landing (même segment) garde son titre complet.
  title: { template: "%s | ChantierFlow", default: "ChantierFlow" },
  description: "Devis, chantiers et factures pour artisans",
};
// cover : la barre basse terrain se cale sur les zones sûres (encoche, barre d'accueil iOS).
export const viewport: Viewport = { themeColor: "#f8fafc", viewportFit: "cover" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" data-scroll-behavior="smooth" className={`${jakarta.variable} h-full antialiased motion-safe:scroll-smooth`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
