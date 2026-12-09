"use client";
import { Mail, MapPin, Phone } from "lucide-react";
import { Empty, ErrorNote, Loading } from "@/components/States";
import { useApi } from "@/hooks/useApi";
import type { Client } from "@/lib/types";

// shortcut: liste en lecture seule (l'API n'expose que GET /clients), ajouter création/édition avec les endpoints.
export default function ClientsPage() {
  const { data: clients, error } = useApi<Client[]>("/clients");
  const link = "inline-flex items-center gap-2 text-slate-600 hover:text-brand-700";

  return (
    <div className="flex flex-col gap-8">
      <header>
        <h1 className="text-2xl font-bold sm:text-3xl">Clients</h1>
        <p className="mt-1 text-slate-600">Coordonnées utilisées sur les devis, factures et fiches chantier</p>
      </header>
      {error && <ErrorNote>{error}</ErrorNote>}
      {!clients && !error && <Loading rows={3} />}
      {clients?.length === 0 && <Empty title="Aucun client pour l'instant" />}
      {!!clients?.length && (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {clients.map((c) => (
            <li key={c.id} className="card flex flex-col gap-3 p-5">
              <div className="flex items-center gap-3">
                <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-50 font-bold text-brand-700">{c.name.charAt(0)}</span>
                <p className="min-w-0 truncate font-semibold text-slate-950">{c.name}</p>
              </div>
              <ul className="flex flex-col gap-1.5 text-sm">
                {c.email && <li><a className={link} href={`mailto:${c.email}`}><Mail className="size-4 shrink-0" />{c.email}</a></li>}
                {c.phone && <li><a className={`${link} tabular-nums`} href={`tel:${c.phone.replace(/\s/g, "")}`}><Phone className="size-4 shrink-0" />{c.phone}</a></li>}
                {c.address && <li className="flex items-start gap-2 text-slate-600"><MapPin className="mt-0.5 size-4 shrink-0" />{c.address}</li>}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
