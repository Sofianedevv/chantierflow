import Link from "next/link";
import { LogoutButton } from "@/components/LogoutButton";

export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return (
    <>
      <header className="border-b border-stone-200 bg-white">
        <nav className="mx-auto flex max-w-6xl items-center gap-4 px-5 py-1">
          <Link href="/dashboard" className="font-semibold">ChantierFlow</Link>
          <Link href="/terrain" className="text-sm text-stone-600 transition-colors hover:text-stone-900">Vue terrain</Link>
          <span className="flex-1" />
          <LogoutButton />
        </nav>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-8">{children}</main>
    </>
  );
}
