import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";

// Un titre simple dans un layout coupe le template du parent : on le redéclare pour les pages enfants.
export const metadata: Metadata = { title: { template: "%s | ChantierFlow", default: "Tableau de bord" } };

export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return <AppShell home="/dashboard">{children}</AppShell>;
}
