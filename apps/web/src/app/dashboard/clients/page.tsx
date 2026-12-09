"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Building2, ChevronRight, Mail, MapPin, Phone, Plus } from "lucide-react";
import { ClientForm } from "@/components/ClientForm";
import { Drawer } from "@/components/Drawer";
import { Empty, ErrorNote, Loading } from "@/components/States";
import { useApi } from "@/hooks/useApi";
import { clientTypeLabels } from "@/lib/labels";
import type { Client } from "@/lib/types";

export default function ClientsPage() {
  const router = useRouter();
  const { data: clients, error } = useApi<Client[]>("/clients");
  const [creating, setCreating] = useState(false);
  const newButton = <button type="button" className="btn btn-primary shrink-0" onClick={() => setCreating(true)}><Plus className="size-4.5" /> Nouveau client</button>;

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">Clients</h1>
          <p className="mt-1 text-slate-600">Coordonnées utilisées sur les devis, factures et fiches chantier</p>
        </div>
        {newButton}
      </header>
      {error && <ErrorNote>{error}</ErrorNote>}
      {!clients && !error && <Loading rows={3} />}
      {clients?.length === 0 && <Empty title="Aucun client pour l'instant">{newButton}</Empty>}
      {!!clients?.length && (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {clients.map((c) => (
            <li key={c.id} className="card relative flex flex-col gap-3 p-5 transition-colors hover:border-brand-300">
              <div className="flex items-center gap-3">
                <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-50 font-bold text-brand-700">
                  {c.type === "COMPANY" ? <Building2 className="size-5" /> : c.name.charAt(0)}
                </span>
                <div className="min-w-0 flex-1">
                  {/* Lien étendu à toute la carte via after:inset-0 */}
                  <Link href={`/dashboard/clients/${c.id}`} className="block truncate font-semibold text-slate-950 after:absolute after:inset-0">{c.name}</Link>
                  <p className="text-sm text-slate-600">{c.type && clientTypeLabels[c.type]}</p>
                </div>
                <ChevronRight aria-hidden className="size-5 shrink-0 text-slate-400" />
              </div>
              <ul className="flex flex-col gap-1.5 text-sm text-slate-600">
                {c.email && <li className="flex items-center gap-2 truncate"><Mail className="size-4 shrink-0" />{c.email}</li>}
                {c.phone && <li className="flex items-center gap-2 tabular-nums"><Phone className="size-4 shrink-0" />{c.phone}</li>}
                {c.address && <li className="flex items-start gap-2"><MapPin className="mt-0.5 size-4 shrink-0" />{c.address}</li>}
              </ul>
            </li>
          ))}
        </ul>
      )}
      <Drawer open={creating} onClose={() => setCreating(false)} title="Nouveau client">
        {creating && <ClientForm onSaved={(c) => router.push(`/dashboard/clients/${c.id}`)} />}
      </Drawer>
    </div>
  );
}
