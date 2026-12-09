import Link from "next/link";
import { Suspense } from "react";
import { BottomNav } from "@/components/AppNav";
import { Logo } from "@/components/Logo";

export default function TerrainLayout({ children }: LayoutProps<"/terrain">) {
  return (
    // --dock : hauteur de la barre basse, lue par les toasts et la barre de statut.
    <div className="flex flex-1 flex-col pb-[calc(var(--dock)+1.5rem)] [--dock:calc(4rem+env(safe-area-inset-bottom))]">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex min-h-14 max-w-xl items-center px-4">
          <Link href="/terrain"><Logo /></Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-5">{children}</main>
      <Suspense>
        <BottomNav />
      </Suspense>
    </div>
  );
}
