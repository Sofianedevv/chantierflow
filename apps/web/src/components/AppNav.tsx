"use client";
import Link from "next/link";
import { FilePlus, HardHat, LayoutDashboard, Users, type LucideIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import type { AuthUser } from "@chantierflow/shared";
import { LogoutButton } from "@/components/LogoutButton";
import { useApi } from "@/hooks/useApi";

type Item = { href: string; label: string; icon: LucideIcon };

/** Lien actif : celui dont l'adresse est le plus long préfixe de la page courante. */
function useActive(items: Item[]) {
  const path = usePathname();
  return items.filter((i) => path === i.href || path.startsWith(i.href + "/")).sort((a, b) => b.href.length - a.href.length)[0]?.href;
}

const officeItems: Item[] = [
  { href: "/dashboard", label: "Tableau de bord", icon: LayoutDashboard },
  { href: "/dashboard/quotes/new", label: "Nouveau devis", icon: FilePlus },
  { href: "/dashboard/team", label: "Équipe", icon: Users },
  { href: "/terrain", label: "Vue terrain", icon: HardHat },
];

/** Bureau : colonne latérale sur grand écran, bandeau défilant sur mobile. */
export function SideNav() {
  const active = useActive(officeItems);
  return (
    <nav aria-label="Navigation principale" className="-mx-4 flex gap-1 overflow-x-auto px-4 [scrollbar-width:none] lg:mx-0 lg:flex-col lg:px-0">
      {officeItems.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          aria-current={i.href === active ? "page" : undefined}
          className="flex min-h-11 shrink-0 items-center gap-2.5 rounded-lg px-3 lg:min-h-9 text-sm font-medium whitespace-nowrap text-slate-300 transition-colors hover:bg-white/10 hover:text-white aria-[current=page]:bg-white/15 aria-[current=page]:text-white"
        >
          <i.icon className="size-4" />
          {i.label}
        </Link>
      ))}
    </nav>
  );
}

/** Terrain : barre basse à portée de pouce. Le lien « Bureau » n'apparaît que pour le gérant. */
export function BottomNav() {
  const { data: me } = useApi<AuthUser>("/auth/me");
  const items: Item[] = [{ href: "/terrain", label: "Chantiers", icon: HardHat }, ...(me?.role === "OWNER" ? [{ href: "/dashboard", label: "Bureau", icon: LayoutDashboard }] : [])];
  const active = useActive(items);
  const tab = "flex min-h-16 flex-1 flex-col items-center justify-center text-sm font-semibold text-slate-600 aria-[current=page]:text-brand-600";
  return (
    <nav aria-label="Navigation terrain" className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto flex max-w-xl">
        {items.map((i) => (
          <Link key={i.href} href={i.href} aria-current={i.href === active ? "page" : undefined} className={tab}>
            <i.icon className="size-5" />
            {i.label}
          </Link>
        ))}
        <LogoutButton className={tab} />
      </div>
    </nav>
  );
}
