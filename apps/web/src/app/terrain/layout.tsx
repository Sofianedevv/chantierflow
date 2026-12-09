import { AppShell } from "@/components/AppShell";

export default function TerrainLayout({ children }: LayoutProps<"/terrain">) {
  return (
    <AppShell home="/terrain">
      {/* Colonne étroite : lecture au pouce, même sur grand écran. */}
      <div className="mx-auto max-w-xl">{children}</div>
    </AppShell>
  );
}
