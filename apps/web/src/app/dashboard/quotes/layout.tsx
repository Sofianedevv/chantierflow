import type { Metadata } from "next";

// La page est un Client Component, qui ne peut pas exporter de metadata.
// Un titre simple dans un layout coupe le template du parent : on le redéclare pour les pages enfants.
export const metadata: Metadata = { title: { template: "%s | ChantierFlow", default: "Devis & Factures" } };

export default function Layout({ children }: LayoutProps<"/dashboard/quotes">) {
  return children;
}
