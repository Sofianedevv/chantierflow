"use client";
import { useRouter } from "next/navigation";
import { Fragment, useState } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { canTransitionQuote, computeQuoteTotals, createQuoteSchema, type QuoteItemType } from "@chantierflow/shared";
import { useApi } from "@/hooks/useApi";
import { api, eur, pct } from "@/lib/api";
import type { Client, Invoice, Quote } from "@/lib/types";

// Saisie en unités humaines (€, %, quantités décimales) ; l'API reçoit centimes, points de base et millièmes.
type Line = { type: QuoteItemType; label: string; quantity: string; unitPrice: string; vatRate: string; discount: string };
type Form = { clientId: string; title: string; validUntil: string; globalDiscount: string; depositRate: string; items: Line[] };

const num = (v: string, factor: number) => Math.round(Number(v.replace(",", ".")) * factor);
const fromInt = (v: number, factor: number) => String(v / factor).replace(".", ",");
const emptyLine: Line = { type: "LABOR", label: "", quantity: "1", unitPrice: "", vatRate: "10", discount: "0" };

const toPayload = (f: Form) => ({
  clientId: f.clientId,
  title: f.title,
  validUntil: f.validUntil || null,
  globalDiscountBp: num(f.globalDiscount || "0", 100),
  depositRateBp: num(f.depositRate || "0", 100),
  items: f.items.map((l) => ({
    type: l.type,
    label: l.label,
    quantityMilli: num(l.quantity, 1000),
    unitPriceCents: num(l.unitPrice || "0", 100),
    vatRateBp: num(l.vatRate, 100),
    discountBp: num(l.discount || "0", 100),
  })),
});

const toForm = (q: Quote): Form => ({
  clientId: q.clientId,
  title: q.title,
  validUntil: q.validUntil?.slice(0, 10) ?? "",
  globalDiscount: fromInt(q.globalDiscountBp, 100),
  depositRate: fromInt(q.depositRateBp, 100),
  items: (q.items ?? []).map((i) => ({
    type: i.type,
    label: i.label,
    quantity: fromInt(i.quantityMilli, 1000),
    unitPrice: (i.unitPriceCents / 100).toFixed(2).replace(".", ","),
    vatRate: fromInt(i.vatRateBp, 100),
    discount: fromInt(i.discountBp, 100),
  })),
});

function liveTotals(f: Form) {
  try {
    return computeQuoteTotals(toPayload(f));
  } catch {
    return null; // Ligne en cours de saisie (quantité vide, nombre invalide…)
  }
}

/** `onChange` recharge le devis après enregistrement. */
export function QuoteEditor({ quote, onChange }: { quote?: Quote; onChange?: () => void }) {
  const router = useRouter();
  const { data: clients } = useApi<Client[]>("/clients");
  const [error, setError] = useState<string>();
  const editable = !quote || quote.status === "DRAFT";
  const { register, control, handleSubmit, formState } = useForm<Form>({
    defaultValues: quote ? toForm(quote) : { clientId: "", title: "", validUntil: "", globalDiscount: "0", depositRate: "30", items: [emptyLine] },
  });
  const { fields, append, remove } = useFieldArray({ control, name: "items" });
  const values = useWatch({ control }) as Form;
  const totals = liveTotals(values);

  const save = handleSubmit(async (f) => {
    setError(undefined);
    const parsed = createQuoteSchema.safeParse(toPayload(f));
    if (!parsed.success) return setError(parsed.error.issues.map((i) => `${i.path.join(".")} : ${i.message}`).join(" · "));
    try {
      const saved = await api<Quote>(quote ? `/quotes/${quote.id}` : "/quotes", { method: quote ? "PATCH" : "POST", json: parsed.data });
      if (quote) onChange?.();
      else router.replace(`/dashboard/quotes/${saved.id}`);
    } catch (e) {
      setError((e as Error).message);
    }
  });

  return (
    <form onSubmit={save} className="grid gap-6 lg:grid-cols-[1fr_18rem]" noValidate>
      <fieldset disabled={!editable} className="flex min-w-0 flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="label" htmlFor="title">Titre</label>
            <input id="title" className="input" {...register("title", { required: true })} />
          </div>
          <div>
            <label className="label" htmlFor="clientId">Client</label>
            <select id="clientId" className="input" {...register("clientId", { required: true })}>
              <option value="">Choisir…</option>
              {/* Même clé avant/après chargement : l'option choisie reste sélectionnée. */}
              {(clients ?? (quote ? [quote.client] : [])).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="validUntil">Valable jusqu&apos;au</label>
            <input id="validUntil" type="date" className="input" {...register("validUntil")} />
          </div>
        </div>

        <div className="card overflow-x-auto p-0">
          <table className="w-full min-w-[48rem] text-sm [&_.input]:px-2">
            <thead className="bg-stone-50 text-left whitespace-nowrap text-stone-600">
              <tr>
                <th className="min-w-40 p-2 font-medium">Désignation</th>
                <th className="w-36 p-2 font-medium">Type</th>
                <th className="w-18 p-2 font-medium">Qté</th>
                <th className="w-24 p-2 font-medium">PU HT €</th>
                <th className="w-20 p-2 font-medium">TVA</th>
                <th className="w-18 p-2 font-medium">Remise %</th>
                <th className="w-24 p-2 text-right font-medium">Total HT</th>
                <th className="w-12" />
              </tr>
            </thead>
            <tbody>
              {fields.map((field, i) => (
                <tr key={field.id} className="border-t border-stone-100">
                  <td className="p-1"><input aria-label="Désignation" className="input" {...register(`items.${i}.label`)} /></td>
                  <td className="p-1">
                    <select aria-label="Type" className="input" {...register(`items.${i}.type`)}>
                      <option value="LABOR">Main-d&apos;œuvre</option>
                      <option value="MATERIAL">Matériel</option>
                    </select>
                  </td>
                  <td className="p-1"><input aria-label="Quantité" inputMode="decimal" className="input" {...register(`items.${i}.quantity`)} /></td>
                  <td className="p-1"><input aria-label="Prix unitaire HT" inputMode="decimal" className="input" {...register(`items.${i}.unitPrice`)} /></td>
                  <td className="p-1">
                    <select aria-label="TVA" className="input" {...register(`items.${i}.vatRate`)}>
                      <option value="10">10 %</option>
                      <option value="20">20 %</option>
                    </select>
                  </td>
                  <td className="p-1"><input aria-label="Remise ligne" inputMode="decimal" className="input" {...register(`items.${i}.discount`)} /></td>
                  <td className="p-2 text-right tabular-nums">{totals ? eur(totals.lineTotalsHtCents[i] ?? 0) : "—"}</td>
                  <td className="p-1">
                    {editable && fields.length > 1 && (
                      <button type="button" aria-label="Supprimer la ligne" className="btn min-h-11 px-3" onClick={() => remove(i)}>×</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {editable && (
          <button type="button" className="btn self-start" onClick={() => append(emptyLine)}>Ajouter une ligne</button>
        )}
      </fieldset>

      <aside className="flex flex-col gap-4 lg:sticky lg:top-6 lg:self-start">
        <div className="card flex flex-col gap-3">
          <fieldset disabled={!editable} className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="globalDiscount">Remise %</label>
              <input id="globalDiscount" inputMode="decimal" className="input" {...register("globalDiscount")} />
            </div>
            <div>
              <label className="label" htmlFor="depositRate">Acompte %</label>
              <input id="depositRate" inputMode="decimal" className="input" {...register("depositRate")} />
            </div>
          </fieldset>
          {totals ? (
            <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm tabular-nums">
              <dt>Sous-total HT</dt><dd className="text-right">{eur(totals.subtotalHtCents)}</dd>
              {totals.globalDiscountCents > 0 && (<><dt>Remise</dt><dd className="text-right">− {eur(totals.globalDiscountCents)}</dd></>)}
              <dt>Total HT</dt><dd className="text-right">{eur(totals.totalHtCents)}</dd>
              {totals.vatBreakdown.map((v) => (
                <Fragment key={v.vatRateBp}><dt>TVA {pct(v.vatRateBp)}</dt><dd className="text-right">{eur(v.vatCents)}</dd></Fragment>
              ))}
              <div className="col-span-2 my-1 border-t border-stone-200" />
              <dt className="text-base font-semibold">Total TTC</dt>
              <dd className="text-right text-base font-semibold">{eur(totals.totalTtcCents)}</dd>
              <dt>Acompte</dt><dd className="text-right">{eur(totals.depositCents)}</dd>
              <dt>Solde</dt><dd className="text-right">{eur(totals.balanceCents)}</dd>
            </dl>
          ) : (
            <p className="text-sm text-stone-500">Complétez les lignes pour voir les totaux</p>
          )}
        </div>
        {editable && <button className="btn btn-primary" disabled={formState.isSubmitting}>{quote ? "Enregistrer" : "Créer le devis"}</button>}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      </aside>
    </form>
  );
}

export function QuoteActions({ quote, onChange }: { quote: Quote; onChange?: () => void }) {
  const [message, setMessage] = useState<string>();
  const { data: invoices, setData: setInvoices } = useApi<Invoice[]>("/invoices");
  const invoice = invoices?.find((i) => i.quoteId === quote.id);

  const run = (action: () => Promise<string | void>) => () =>
    action().then((m) => { setMessage(m ?? undefined); onChange?.(); }, (e: Error) => setMessage(e.message));

  const share = run(async () => {
    const { url, emailSent } = await api<{ url: string; emailSent: boolean }>(`/quotes/${quote.id}/share`, { method: "POST" });
    await navigator.clipboard.writeText(url).catch(() => undefined);
    return `Lien copié${emailSent ? " et envoyé au client" : ""} : ${url}`;
  });
  const start = run(async () => {
    await api(`/quotes/${quote.id}/status`, { method: "PATCH", json: { status: "IN_PROGRESS" } });
  });
  const convert = run(async () => {
    const created = await api<Invoice>(`/quotes/${quote.id}/convert-to-invoice`, { method: "POST" });
    setInvoices([...(invoices ?? []), created]);
    return `Facture ${created.reference} émise`;
  });

  // Une seule action principale : l'étape suivante du devis.
  const canStart = canTransitionQuote(quote.status, "IN_PROGRESS", quote);
  const canConvert = quote.status === "IN_PROGRESS" && !invoice;
  const shareFirst = !canStart && !canConvert && !invoice;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2 *:grow sm:*:grow-0">
        {canStart && <button type="button" className="btn btn-primary" onClick={start}>Démarrer le chantier</button>}
        {canConvert && <button type="button" className="btn btn-primary" onClick={convert}>Convertir en facture</button>}
        <button type="button" className={`btn ${shareFirst ? "btn-primary" : ""}`} onClick={share}>Partager au client</button>
        <a className="btn" href={`/api/quotes/${quote.id}/pdf`} download>Télécharger le PDF</a>
        {invoice && <a className="btn btn-primary order-first" href={`/api/invoices/${invoice.id}/pdf`} download>Facture {invoice.reference} (PDF)</a>}
      </div>
      {message && <p role="status" className="break-all rounded-lg bg-stone-100 p-3 text-sm text-stone-700">{message}</p>}
    </div>
  );
}
