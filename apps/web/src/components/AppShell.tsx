import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { BottomBar, MobileTopActions, Sidebar } from "@/components/AppNav";
import { Logo } from "@/components/Logo";

/**
 * Coque commune bureau et terrain. --dock : hauteur de la barre basse mobile (0 dès 768 px),
 * lue par les toasts et les barres collées en bas de page.
 * Les navigations sont sous Suspense : usePathname suspend sur les pages à paramètre dynamique (cacheComponents).
 */
export function AppShell({ home, children }: { home: string; children: ReactNode }) {
  return (
    <div className="flex flex-1 [--dock:calc(4rem+env(safe-area-inset-bottom))] md:[--dock:0px]">
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-8 border-r border-slate-200 bg-white px-3 py-5 md:flex">
        <Link href={home} className="rounded-lg px-3 focus-visible:outline-2 focus-visible:outline-brand-600"><Logo /></Link>
        <Suspense>
          <Sidebar />
        </Suspense>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex min-h-14 items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-4 backdrop-blur md:hidden">
          <Link href={home}><Logo /></Link>
          <Suspense>
            <MobileTopActions />
          </Suspense>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 pt-6 pb-[calc(var(--dock)+1.5rem)] sm:px-8 md:pt-10">{children}</main>
      </div>
      <Suspense>
        <BottomBar />
      </Suspense>
    </div>
  );
}
