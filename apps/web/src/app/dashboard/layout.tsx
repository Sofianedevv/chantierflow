import Link from "next/link";
import { Suspense } from "react";
import { SideNav } from "@/components/AppNav";
import { LogoutButton } from "@/components/LogoutButton";
import { Logo } from "@/components/Logo";

export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return (
    <div className="flex flex-1 flex-col lg:flex-row">
      <aside className="flex flex-col gap-3 bg-slate-900 px-4 py-3 lg:sticky lg:top-0 lg:h-dvh lg:w-60 lg:shrink-0 lg:gap-8 lg:py-6">
        <div className="flex items-center justify-between">
          <Link href="/dashboard" className="rounded-lg focus-visible:outline-2 focus-visible:outline-white">
            <Logo inverted />
          </Link>
          <LogoutButton className="btn btn-ghost min-h-10 text-slate-300 hover:bg-white/10 hover:text-white lg:hidden" />
        </div>
        {/* usePathname suspend sur les pages à paramètre dynamique (cacheComponents) */}
        <Suspense fallback={<div className="h-11" />}>
          <SideNav />
        </Suspense>
        <LogoutButton className="btn btn-ghost mt-auto hidden justify-start text-slate-300 hover:bg-white/10 hover:text-white lg:flex" />
      </aside>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-8 lg:py-10">{children}</main>
    </div>
  );
}
