"use client";
import { useRouter } from "next/navigation";
import { Banknote, FileDown, HardHat, Plus, Receipt, Share2, Trash2 } from "lucide-react";
import { Fragment, useRef, useState, type ReactNode } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { canTransitionQuote, computeQuoteTotals, createQuoteSchema, type QuoteItemType, type RecordDepositInput } from "@chantierflow/shared";
import { useApi } from "@/hooks/useApi";
import { useToast } from "@/hooks/useToast";
import { api, date, eur, pct } from "@/lib/api";
import { depositMethodLabels } from "@/lib/labels";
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

/** `onChange` recharge le devis après enregistrement ; `actions` s'affiche sous le récapitulatif collant. */
export function QuoteEditor({ quote, onChange, actions }: { quote?: Quote; onChange?: () => void; actions?: ReactNode }) {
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
    <form onSubmit={save} className="grid gap-6 lg:grid-cols-[1fr_20rem]" noValidate>
      <fieldset disabled={!editable} className="flex min-w-0 flex-col gap-4">
        <div className="card grid gap-4 sm:grid-cols-2">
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

        {/* Mobile : chaque ligne devient une fiche empilée (CSS seul, mêmes champs enregistrés). */}
        <div className="card overflow-x-auto p-0">
          <table className="lines-table w-full min-w-[44rem] text-sm max-sm:block max-sm:min-w-0 [&_.input]:px-2">
            <thead className="bg-slate-50 text-left whitespace-nowrap text-slate-700 max-sm:hidden">
              <tr>
                <th className="p-2 font-medium">Désignation</th>
                <th className="w-36 p-2 font-medium">Type</th>
                <th className="w-16 p-2 font-medium">Qté</th>
                <th className="w-24 p-2 font-medium">PU HT €</th>
                <th className="w-20 p-2 font-medium">TVA</th>
                <th className="w-20 p-2 font-medium">Remise %</th>
                <th className="w-24 p-2 text-right font-medium">Total HT</th>
                <th className="w-12" />
              </tr>
            </thead>
            <tbody className="max-sm:block">
              {fields.map((field, i) => (
                <tr key={field.id} className="border-t border-slate-100 max-sm:grid max-sm:grid-cols-6 max-sm:gap-x-2 max-sm:gap-y-3 max-sm:p-4 max-sm:first:border-t-0 [&>td]:max-sm:p-0">
                  <td className="p-1 max-sm:col-span-6" data-label={`Ligne ${i + 1}`}><input aria-label="Désignation" className="input" {...register(`items.${i}.label`)} /></td>
                  <td className="p-1 max-sm:col-span-4" data-label="Type">
                    <select aria-label="Type" className="input" {...register(`items.${i}.type`)}>
                      <option value="LABOR">Main-d&apos;œuvre</option>
                      <option value="MATERIAL">Matériel</option>
                    </select>
                  </td>
                  <td className="p-1 max-sm:col-span-2" data-label="Qté"><input aria-label="Quantité" inputMode="decimal" className="input" {...register(`items.${i}.quantity`)} /></td>
                  <td className="p-1 max-sm:col-span-2" data-label="PU HT €"><input aria-label="Prix unitaire HT" inputMode="decimal" className="input" {...register(`items.${i}.unitPrice`)} /></td>
                  <td className="p-1 max-sm:col-span-2" data-label="TVA">
                    <select aria-label="TVA" className="input" {...register(`items.${i}.vatRate`)}>
                      <option value="10">10 %</option>
                      <option value="20">20 %</option>
                    </select>
                  </td>
                  <td className="p-1 max-sm:col-span-2" data-label="Remise %"><input aria-label="Remise ligne" inputMode="decimal" className="input" {...register(`items.${i}.discount`)} /></td>
                  <td className="p-2 text-right tabular-nums max-sm:col-span-4 max-sm:self-center max-sm:text-left max-sm:text-base max-sm:font-semibold">
                    <span className="text-sm font-normal text-slate-700 sm:hidden">Total HT </span>
                    {totals ? eur(totals.lineTotalsHtCents[i] ?? 0) : "—"}
                  </td>
                  <td className="p-1 max-sm:col-span-2 max-sm:flex max-sm:justify-end">
                    {editable && fields.length > 1 && (
                      <button type="button" aria-label="Supprimer la ligne" className="btn btn-ghost min-h-11 px-3 text-slate-500 hover:text-red-700" onClick={() => remove(i)}><Trash2 className="size-4.5" /></button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {editable && (
          <button type="button" className="btn self-start" onClick={() => append(emptyLine)}><Plus className="size-4.5" /> Ajouter une ligne</button>
        )}
      </fieldset>

      <aside className="flex flex-col gap-4 lg:sticky lg:top-10 lg:self-start">
        <div className="card flex flex-col gap-4">
          <h2 className="font-bold">Récapitulatif</h2>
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
            <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-sm text-slate-600 tabular-nums [&_dd]:text-right [&_dd]:text-slate-900">
              <dt>Sous-total HT</dt><dd>{eur(totals.subtotalHtCents)}</dd>
              {totals.globalDiscountCents > 0 && (<><dt>Remise</dt><dd>− {eur(totals.globalDiscountCents)}</dd></>)}
              <dt>Total HT</dt><dd>{eur(totals.totalHtCents)}</dd>
              {totals.vatBreakdown.map((v) => (
                <Fragment key={v.vatRateBp}><dt>TVA {pct(v.vatRateBp)}</dt><dd>{eur(v.vatCents)}</dd></Fragment>
              ))}
              <div className="col-span-2 my-1 border-t border-slate-200" />
              <dt className="self-baseline text-base font-semibold text-slate-950">Total TTC</dt>
              <dd className="self-baseline text-2xl font-bold tracking-tight text-slate-950">{eur(totals.totalTtcCents)}</dd>
              <dt>Acompte {values.depositRate || 0} %</dt><dd className="font-semibold">{eur(totals.depositCents)}</dd>
              <dt>Solde</dt><dd>{eur(totals.balanceCents)}</dd>
            </dl>
          ) : (
            <p className="text-sm text-slate-600">Complétez les lignes pour voir les totaux</p>
          )}
          {editable && (
            <button className="btn btn-primary hidden lg:flex" aria-busy={formState.isSubmitting} disabled={formState.isSubmitting}>
              {quote ? "Enregistrer" : "Créer le devis"}
            </button>
          )}
        </div>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {actions}
      </aside>

      {/* Mobile : total et enregistrement toujours à portée, collés en bas du formulaire. */}
      <div className="sticky bottom-(--dock) -mx-4 flex items-center gap-4 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:-mx-8 sm:px-8 lg:hidden">
        <p className="flex-1 text-sm text-slate-700">
          Total TTC <span className="block text-xl font-semibold text-slate-950 tabular-nums">{totals ? eur(totals.totalTtcCents) : "—"}</span>
        </p>
        {editable && (
          <button className="btn btn-primary" aria-busy={formState.isSubmitting} disabled={formState.isSubmitting}>
            {quote ? "Enregistrer" : "Créer le devis"}
          </button>
        )}
      </div>
    </form>
  );
}

export function QuoteActions({ quote, onChange }: { quote: Quote; onChange?: () => void }) {
  const [busy, setBusy] = useState<string>();
  const { toast, notify } = useToast();
  const { data: invoices, setData: setInvoices } = useApi<Invoice[]>("/invoices");
  const invoice = invoices?.find((i) => i.quoteId === quote.id);

  type Feedback = Parameters<typeof notify>[0];
  const run = (name: string, action: () => Promise<Feedback>) => () => {
    setBusy(name);
    action()
      .then((t) => { notify(t); onChange?.(); }, (e: Error) => notify({ text: e.message, error: true }))
      .finally(() => setBusy(undefined));
  };

  const share = run("share", async () => {
    const { url, emailSent } = await api<{ url: string; emailSent: boolean }>(`/quotes/${quote.id}/share`, { method: "POST" });
    const copied = await navigator.clipboard.writeText(url).then(() => true, () => false);
    const sent = emailSent ? " et envoyé au client" : "";
    // Sans presse-papiers, le lien reste affiché jusqu'à ce que l'artisan le copie.
    return copied ? { text: `Lien copié${sent}` } : { text: `Lien de partage${sent} : ${url}`, sticky: true };
  });
  const start = run("start", async () => {
    await api(`/quotes/${quote.id}/status`, { method: "PATCH", json: { status: "IN_PROGRESS" } });
    return { text: "Chantier démarré" };
  });
  // Pas de <form> : QuoteActions est rendu dans le formulaire de l'éditeur, et les formulaires ne s'imbriquent pas.
  const depositFields = useRef<HTMLFieldSetElement>(null);
  const recordDeposit = () => {
    const field = (name: string) => (depositFields.current?.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement).value;
    const body = {
      method: field("method") as RecordDepositInput["method"],
      paidAt: field("paidAt") || undefined,
      reference: field("reference") || undefined,
    };
    run("deposit", async () => {
      await api(`/quotes/${quote.id}/deposit`, { method: "POST", json: body });
      return { text: "Acompte enregistré" };
    })();
  };
  const convert = run("convert", async () => {
    const created = await api<Invoice>(`/quotes/${quote.id}/convert-to-invoice`, { method: "POST" });
    setInvoices([...(invoices ?? []), created]);
    return { text: `Facture ${created.reference} émise` };
  });

  // Une seule action principale : l'étape suivante du devis.
  const canStart = canTransitionQuote(quote.status, "IN_PROGRESS", quote);
  const awaitingDeposit = quote.status === "SIGNED" && quote.depositCents > 0;
  // Facturable dès la signature (acompte réglé s'il y en a un) : règle partagée avec l'API.
  const canConvert = canTransitionQuote(quote.status, "INVOICED", quote) && !invoice;
  const shareFirst = !canStart && !canConvert && !invoice && !awaitingDeposit;

  return (
    <section aria-label="Actions" className="card flex flex-col gap-2">
      <h2 className="mb-1 font-bold">Actions</h2>
      {awaitingDeposit && (
        <fieldset
          ref={depositFields}
          className="flex flex-col gap-2 rounded-lg border border-slate-200 p-3"
          // Entrée dans un champ enregistre l'acompte au lieu de soumettre le formulaire de l'éditeur.
          onKeyDown={(e) => { if (e.key === "Enter" && e.target instanceof HTMLInputElement) { e.preventDefault(); if (!busy) recordDeposit(); } }}
        >
          <legend className="text-sm font-semibold">Acompte de {eur(quote.depositCents)} attendu</legend>
          <label className="label" htmlFor="deposit-method">Mode de règlement</label>
          <select id="deposit-method" name="method" className="input" defaultValue="TRANSFER">
            {(["TRANSFER", "CHECK", "CASH"] as const).map((m) => <option key={m} value={m}>{depositMethodLabels[m]}</option>)}
          </select>
          <label className="label" htmlFor="deposit-date">Reçu le (optionnel)</label>
          <input id="deposit-date" name="paidAt" type="date" className="input" max={new Date().toISOString().slice(0, 10)} />
          <label className="label" htmlFor="deposit-ref">Référence (optionnel)</label>
          <input id="deposit-ref" name="reference" className="input" maxLength={120} placeholder="N° de chèque, libellé du virement…" />
          <button type="button" className="btn btn-primary" aria-busy={busy === "deposit"} disabled={!!busy} onClick={recordDeposit}><Banknote className="size-4.5" /> Marquer l&apos;acompte reçu</button>
        </fieldset>
      )}
      {quote.depositPaidAt && (
        <p className="text-sm text-slate-600">
          Acompte reçu le {date(quote.depositPaidAt)}{quote.depositMethod && ` (${depositMethodLabels[quote.depositMethod]}${quote.depositReference ? `, ${quote.depositReference}` : ""})`}
        </p>
      )}
      {canStart && <button type="button" className="btn btn-primary" aria-busy={busy === "start"} disabled={!!busy} onClick={start}><HardHat className="size-4.5" /> Démarrer le chantier</button>}
      <button type="button" className={`btn ${shareFirst ? "btn-primary" : ""}`} aria-busy={busy === "share"} disabled={!!busy} onClick={share}><Share2 className="size-4.5" /> Partager le lien client</button>
      <a className="btn" href={`/api/quotes/${quote.id}/pdf`} download><FileDown className="size-4.5" /> PDF du devis</a>
      {invoice ? (
        <a className="btn btn-primary" href={`/api/invoices/${invoice.id}/pdf`} download><Receipt className="size-4.5" /> Facture {invoice.reference} (PDF)</a>
      ) : (
        <>
          <button type="button" className={`btn ${canConvert ? "btn-primary" : ""}`} aria-busy={busy === "convert"} disabled={!!busy || !canConvert} aria-describedby={canConvert ? undefined : "convert-hint"} onClick={convert}>
            <Receipt className="size-4.5" /> Convertir en facture
          </button>
          {!canConvert && <p id="convert-hint" className="text-xs text-slate-500">{awaitingDeposit ? "Disponible une fois l'acompte reçu" : "Disponible une fois le devis signé"}</p>}
        </>
      )}
      {toast}
    </section>
  );
}
