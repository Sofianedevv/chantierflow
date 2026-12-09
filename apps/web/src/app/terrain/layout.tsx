import Link from "next/link";
import { LogoutButton } from "@/components/LogoutButton";

export default function TerrainLayout({ children }: LayoutProps<"/terrain">) {
  return (
    <>
      <header className="sticky top-0 z-10 border-b border-stone-200 bg-white">
        <nav className="mx-auto flex max-w-xl items-center gap-4 px-4 py-3">
          <Link href="/terrain" className="font-semibold">Mes chantiers</Link>
          <span className="flex-1" />
          <LogoutButton />
        </nav>
      </header>
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-5">{children}</main>
    </>
  );
}
