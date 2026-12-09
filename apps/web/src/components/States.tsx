import type { ReactNode } from "react";
import type { Tone } from "@/lib/labels";

export function Loading({ rows = 3 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Chargement" className="flex flex-col gap-3">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-20 animate-pulse rounded-xl bg-slate-200 motion-reduce:animate-none" />
      ))}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
      <p className="font-semibold">{title}</p>
      {children}
    </div>
  );
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{children}</p>;
}

// Classes écrites en entier : Tailwind ne détecte pas les noms construits dynamiquement.
const badge: Record<Tone, string> = {
  slate: "bg-slate-100 text-slate-700 ring-slate-300 [&>i]:bg-slate-500",
  sky: "bg-sky-50 text-sky-800 ring-sky-200 [&>i]:bg-sky-500",
  violet: "bg-violet-50 text-violet-800 ring-violet-200 [&>i]:bg-violet-500",
  indigo: "bg-indigo-50 text-indigo-800 ring-indigo-200 [&>i]:bg-indigo-500",
  amber: "bg-amber-50 text-amber-900 ring-amber-300 [&>i]:bg-amber-500",
  teal: "bg-teal-50 text-teal-800 ring-teal-200 [&>i]:bg-teal-600",
  emerald: "bg-emerald-50 text-emerald-800 ring-emerald-200 [&>i]:bg-emerald-600",
  red: "bg-red-50 text-red-800 ring-red-200 [&>i]:bg-red-600",
};

export function StatusBadge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span className={`badge ${badge[tone]}`}>
      <i aria-hidden className="size-1.5 rounded-full" />
      {children}
    </span>
  );
}
