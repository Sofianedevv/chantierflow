"use client";
import Link from "next/link";
import { ArrowLeft, Mail, MapPin, Pencil, Phone } from "lucide-react";
import { use, useState } from "react";
import { ClientForm } from "@/components/ClientForm";
import { Drawer } from "@/components/Drawer";
import { InvoiceTable } from "@/components/InvoiceTable";
import { NewQuoteButton, QuoteTable } from "@/components/QuoteTable";
import { Empty, ErrorNote, Loading } from "@/components/States";
import { useApi } from "@/hooks/useApi";
import { clientTypeLabels } from "@/lib/labels";
import type { ClientDetail as Detail } from "@/lib/types";

export function ClientDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: client, error, reload } = useApi<Detail>(`/clients/${id}`);
  const [editing, setEditing] = useState(false);
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!client) return <Loading />;
  const link = "inline-flex items-center gap-2 text-slate-700 hover:text-brand-700";

  return (
    <div className="flex flex-col gap-10">
      <title>{`${client.name} | ChantierFlow`}</title>
      <header className="flex flex-col gap-4">
        <Link href="/dashboard/clients" className="inline-flex items-center gap-1.5 self-start text-sm font-medium text-slate-600 transition-colors hover:text-slate-950"><ArrowLeft className="size-4" /> Clients</Link>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold sm:text-3xl">{client.name}</h1>
            <p className="mt-1 text-slate-600">
              {clientTypeLabels[client.type]}
              {client.siret && <> · SIRET <span className="tabular-nums">{client.siret}</span></>}
            </p>
          </div>
          <button type="button" className="btn shrink-0" onClick={() => setEditing(true)}><Pencil className="size-4" /> Modifier</button>
        </div>
        <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {client.email && <li><a className={link} href={`mailto:${client.email}`}><Mail className="size-4 shrink-0" />{client.email}</a></li>}
          {client.phone && <li><a className={`${link} tabular-nums`} href={`tel:${client.phone.replace(/\s/g, "")}`}><Phone className="size-4 shrink-0" />{client.phone}</a></li>}
          {client.address && <li className="flex items-start gap-2 text-slate-700"><MapPin className="mt-0.5 size-4 shrink-0" />{client.address}</li>}
          {!client.email && !client.phone && !client.address && <li className="text-slate-500">Aucune coordonnée renseignée</li>}
        </ul>
      </header>

      <section className="flex flex-col gap-4">
        <h2 className="text-lg font-bold">Devis <span className="font-medium text-slate-500 tabular-nums">{client.quotes.length}</span></h2>
        {client.quotes.length ? <QuoteTable quotes={client.quotes} invoices={client.invoices} /> : <Empty title="Aucun devis pour ce client"><NewQuoteButton /></Empty>}
      </section>
      <section className="flex flex-col gap-4">
        <h2 className="text-lg font-bold">Factures &amp; avoirs <span className="font-medium text-slate-500 tabular-nums">{client.invoices.length}</span></h2>
        <InvoiceTable invoices={client.invoices} />
      </section>

      <Drawer open={editing} onClose={() => setEditing(false)} title="Modifier le client">
        {editing && <ClientForm client={client} onSaved={() => { setEditing(false); reload(); }} />}
      </Drawer>
    </div>
  );
}
