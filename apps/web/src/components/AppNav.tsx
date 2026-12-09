"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Building2, Contact, FileText, HardHat, LayoutDashboard, UsersRound, type LucideIcon } from "lucide-react";
import type { AuthUser } from "@chantierflow/shared";
import { LogoutButton } from "@/components/LogoutButton";
import { StatusBadge } from "@/components/States";
import { useApi } from "@/hooks/useApi";

type Item = { href: string; label: string; short: string; icon: LucideIcon; ownerOnly?: boolean };

const items: Item[] = [
  { href: "/dashboard", label: "Tableau de bord", short: "Accueil", icon: LayoutDashboard, ownerOnly: true },
  { href: "/dashboard/quotes", label: "Devis & Factures", short: "Devis", icon: FileText, ownerOnly: true },
  { href: "/terrain", label: "Chantiers terrain", short: "Chantiers", icon: HardHat },
  { href: "/dashboard/clients", label: "Clients", short: "Clients", icon: Contact, ownerOnly: true },
  { href: "/dashboard/team", label: "Équipe", short: "Équipe", icon: UsersRound, ownerOnly: true },
  { href: "/dashboard/settings", label: "Entreprise", short: "Entreprise", icon: Building2, ownerOnly: true },
];

/** Liens visibles pour l'utilisateur connecté, et celui de la page courante (plus long préfixe). */
function useNav() {
  const path = usePathname();
  const { data: me } = useApi<AuthUser>("/auth/me");
  // Tant que le rôle est inconnu, seuls les liens communs : un collaborateur ne voit jamais le bureau.
  const visible = items.filter((i) => !i.ownerOnly || me?.role === "OWNER");
  const active = visible.filter((i) => path === i.href || path.startsWith(i.href + "/")).sort((a, b) => b.href.length - a.href.length)[0]?.href;
  return { me, visible, active };
}

function RoleBadge({ me }: { me?: AuthUser }) {
  if (!me) return null;
  // Mêmes couleurs que la liste Équipe.
  return me.role === "OWNER" ? <StatusBadge tone="indigo">Patron</StatusBadge> : <StatusBadge tone="amber">Collaborateur</StatusBadge>;
}

/** Bureau et terrain, à partir de 768 px : colonne fixe de 240 px. */
export function Sidebar() {
  const { me, visible, active } = useNav();
  return (
    <>
      <nav aria-label="Navigation principale" className="flex flex-col gap-1">
        {visible.map((i) => (
          <Link
            key={i.href}
            href={i.href}
            aria-current={i.href === active ? "page" : undefined}
            className="flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 aria-[current=page]:bg-brand-50 aria-[current=page]:text-brand-700"
          >
            <i.icon className="size-4.5" />
            {i.label}
          </Link>
        ))}
      </nav>
      <div className="mt-auto flex flex-col gap-3 border-t border-slate-200 pt-4">
        {me && (
          <div className="flex flex-col items-start gap-1.5 px-3">
            <span className="w-full truncate text-sm font-semibold text-slate-950">{me.name}</span>
            <RoleBadge me={me} />
          </div>
        )}
        <LogoutButton className="btn btn-ghost min-h-10 justify-start px-3 text-sm text-slate-600 [&_svg]:size-4.5" />
      </div>
    </>
  );
}

/** Mobile (< 768 px) : barre basse à portée de pouce, quatre destinations au plus. */
export function BottomBar() {
  const { visible, active } = useNav();
  return (
    <nav aria-label="Navigation mobile" className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
      <div className="mx-auto flex max-w-xl">
        {visible.slice(0, 4).map((i) => (
          <Link
            key={i.href}
            href={i.href}
            aria-current={i.href === active ? "page" : undefined}
            className="flex min-h-16 flex-1 flex-col items-center justify-center gap-1 text-xs font-semibold text-slate-600 aria-[current=page]:text-brand-600"
          >
            <i.icon className="size-6" />
            {i.short}
          </Link>
        ))}
      </div>
    </nav>
  );
}

/** Mobile : ce que la barre basse ne contient pas (équipe, déconnexion). */
export function MobileTopActions() {
  const { me, visible, active } = useNav();
  const extra = visible.slice(4);
  return (
    <div className="flex items-center gap-1">
      <RoleBadge me={me} />
      {extra.map((i) => (
        <Link key={i.href} href={i.href} aria-label={i.label} aria-current={i.href === active ? "page" : undefined} className="btn btn-ghost min-h-11 px-3 aria-[current=page]:text-brand-600">
          <i.icon className="size-5" />
        </Link>
      ))}
      <LogoutButton className="btn btn-ghost min-h-11 px-3 [&>span]:sr-only" />
    </div>
  );
}
