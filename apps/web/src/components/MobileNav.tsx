"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { Menu, X } from "lucide-react";
import { DemoButton } from "@/components/DemoButton";

/** Menu mobile de la landing : popover natif (Escape et clic extérieur ferment sans code). */
export function MobileNav({ links }: { links: { href: string; label: string }[] }) {
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const close = () => panel.current?.hidePopover();
  return (
    <>
      <button
        type="button"
        popoverTarget="mobile-nav"
        aria-expanded={open}
        aria-controls="mobile-nav"
        aria-label={open ? "Fermer le menu" : "Ouvrir le menu"}
        className="grid size-11 shrink-0 place-items-center rounded-lg text-slate-700 hover:bg-slate-200/60 lg:hidden"
      >
        {open ? <X className="size-6" /> : <Menu className="size-6" />}
      </button>
      <div
        id="mobile-nav"
        ref={panel}
        popover="auto"
        onToggle={(e) => setOpen((e.nativeEvent as ToggleEvent).newState === "open")}
        className="fixed top-16 bottom-auto left-0 m-0 h-auto w-full border-b border-slate-200 bg-white p-5 shadow-lg lg:hidden"
      >
        <nav aria-label="Sections" className="flex flex-col">
          {links.map((n) => (
            <a key={n.href} href={n.href} onClick={close} className="rounded-lg px-3 py-3 font-medium text-slate-700 hover:bg-slate-100">{n.label}</a>
          ))}
        </nav>
        <div className="mt-4 flex flex-col gap-2 border-t border-slate-200 pt-4 [&_.btn]:w-full">
          <Link href="/login" className="btn">Se connecter</Link>
          <DemoButton>Tester la démo (1&nbsp;clic)</DemoButton>
        </div>
      </div>
    </>
  );
}
