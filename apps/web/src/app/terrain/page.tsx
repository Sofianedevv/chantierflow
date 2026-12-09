"use client";
import Link from "next/link";
import { interventionStatusOf } from "@chantierflow/shared";
import { useApi } from "@/hooks/useApi";
import { date } from "@/lib/api";
import { interventionStatusLabels } from "@/lib/labels";
import type { Intervention } from "@/lib/types";

const badge = { SCHEDULED: "bg-stone-100 text-stone-700", IN_PROGRESS: "bg-amber-100 text-amber-900", DONE: "bg-emerald-100 text-emerald-900" };

export default function TerrainPage() {
  const { data, error } = useApi<Intervention[]>("/interventions");
  if (error) return <p role="alert" className="text-red-700">{error}</p>;
  if (!data) return <p className="text-stone-500">Chargement…</p>;
  if (!data.length) return <p className="text-stone-500">Aucun chantier planifié.</p>;
  return (
    <ul className="flex flex-col gap-3">
      {data.map((i) => {
        const status = interventionStatusOf(i);
        return (
          <li key={i.id}>
            <Link href={`/terrain/${i.id}`} className="card block active:bg-stone-100">
              <div className="flex items-start justify-between gap-3">
                <p className="text-lg font-semibold leading-snug">{i.quote?.title ?? i.client.name}</p>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-sm font-medium ${badge[status]}`}>{interventionStatusLabels[status]}</span>
              </div>
              <p className="text-stone-600">{i.client.name}</p>
              <p className="text-sm text-stone-500">{i.client.address ?? "Adresse non renseignée"} · {date(i.scheduledAt)}</p>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
