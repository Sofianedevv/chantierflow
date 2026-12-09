"use client";
import Link from "next/link";
import { CalendarDays, ChevronRight, MapPin } from "lucide-react";
import { interventionStatusOf } from "@chantierflow/shared";
import { Empty, ErrorNote, Loading, StatusBadge } from "@/components/States";
import { useApi } from "@/hooks/useApi";
import { date } from "@/lib/api";
import { interventionStatusLabels, interventionStatusTones } from "@/lib/labels";
import type { Intervention } from "@/lib/types";

export default function TerrainPage() {
  const { data, error } = useApi<Intervention[]>("/interventions");
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <Loading />;
  if (!data.length)
    return (
      <Empty title="Aucun chantier planifié">
        <p className="text-sm text-slate-700">Les interventions qui vous sont attribuées apparaîtront ici</p>
      </Empty>
    );
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">Mes chantiers</h1>
      <ul className="flex flex-col gap-3">
        {data.map((i) => {
          const status = interventionStatusOf(i);
          return (
            <li key={i.id}>
              <Link href={`/terrain/${i.id}`} className="card flex items-center gap-3 p-5 transition-colors hover:border-slate-300 active:bg-slate-50">
                <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <span className="flex items-center justify-between gap-2 text-sm text-slate-600">
                    <StatusBadge tone={interventionStatusTones[status]}>{interventionStatusLabels[status]}</StatusBadge>
                    <span className="inline-flex items-center gap-1.5 tabular-nums"><CalendarDays className="size-4" />{date(i.scheduledAt)}</span>
                  </span>
                  <span className="text-lg font-bold leading-snug">{i.quote?.title ?? i.client.name}</span>
                  <span className="font-medium text-slate-700">{i.client.name}</span>
                  <span className="flex items-start gap-1.5 text-sm text-slate-600"><MapPin className="mt-0.5 size-4 shrink-0" />{i.client.address ?? "Adresse non renseignée"}</span>
                </span>
                <ChevronRight aria-hidden className="size-5 shrink-0 text-slate-400" />
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
