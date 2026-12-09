"use client";
import Link from "next/link";
import { interventionStatusOf } from "@chantierflow/shared";
import { Empty, ErrorNote, Loading, StatusDot } from "@/components/States";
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
        <p className="text-sm text-stone-500">Les interventions qui vous sont attribuées apparaîtront ici</p>
      </Empty>
    );
  return (
    <ul className="flex flex-col gap-3">
      {data.map((i) => {
        const status = interventionStatusOf(i);
        return (
          <li key={i.id}>
            <Link href={`/terrain/${i.id}`} className="card flex flex-col gap-1 transition-colors active:bg-stone-100">
              <p className="flex items-center gap-2 text-sm text-stone-600">
                <StatusDot tone={interventionStatusTones[status]} />
                {interventionStatusLabels[status]}
                <span className="ml-auto tabular-nums">{date(i.scheduledAt)}</span>
              </p>
              <p className="text-lg font-semibold leading-snug">{i.quote?.title ?? i.client.name}</p>
              <p className="text-stone-600">{i.client.name}</p>
              <p className="text-sm text-stone-500">{i.client.address ?? "Adresse non renseignée"}</p>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
