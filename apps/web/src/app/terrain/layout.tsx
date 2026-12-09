import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";

// Un titre simple dans un layout coupe le template du parent : on le redéclare pour les pages enfants.
export const metadata: Metadata = { title: { template: "%s | ChantierFlow", default: "Mes chantiers" } };

export default function TerrainLayout({ children }: LayoutProps<"/terrain">) {
  return (
    <AppShell home="/terrain">
      {/* Colonne étroite : lecture au pouce, même sur grand écran. */}
      <div className="mx-auto max-w-xl">{children}</div>
    </AppShell>
  );
}
