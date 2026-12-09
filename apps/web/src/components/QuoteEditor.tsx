"use client";
import { useRouter } from "next/navigation";
import { Ban, Banknote, BookmarkPlus, Copy, FileCode, FileDown, HardHat, Library, Mail, Plus, Receipt, ReceiptText, Send, Share2, ThumbsDown, Trash2, UserPlus } from "lucide-react";
import { Fragment, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { canTransitionQuote, computeQuoteTotals, createQuoteSchema, VAT_RATES_BP, type QuoteItemType, type RecordDepositInput } from "@chantierflow/shared";
import { ClientForm } from "@/components/ClientForm";
import { Drawer } from "@/components/Drawer";
import { useApi } from "@/hooks/useApi";
import { useToast } from "@/hooks/useToast";
import { api, date, eur, pct } from "@/lib/api";
import { StatusBadge } from "@/components/States";
import { depositMethodLabels, eInvoiceStatusLabels, isOverdue } from "@/lib/labels";
import type { CatalogItem, Client, Invoice, Quote } from "@/lib/types";

// Saisie en unités humaines (€, %, quantités décimales) ; l'API reçoit centimes, points de base et millièmes.
type Line = { type: QuoteItemType; label: string; quantity: string; unitPrice: string; vatRate: string; discount: string };
type Form = { clientId: string; title: string; validUntil: string; globalDiscount: string; depositRate: string; items: Line[] };

const num = (v: string, factor: number) => Math.round(Number(v.replace(",", ".")) * factor);
const fromInt = (v: number, factor: number) => String(v / factor).replace(".", ",");
const emptyLine: Line = { type: "LABOR", label: "", quantity: "1", unitPrice: "", vatRate: "10", discount: "0" };
const price = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");
const vatLabels: Record<number, string> = { 2000: "20 %", 1000: "10 %", 550: "5,5 % (énergie)", 0: "0 % (autoliq.)" };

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
    unitPrice: price(i.unitPriceCents),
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
  const { data: clients, setData: setClients } = useApi<Client[]>("/clients");
  const { data: catalog, setData: setCatalog } = useApi<CatalogItem[]>("/catalog");
  const [error, setError] = useState<string>();
  const [drawer, setDrawer] = useState<"client" | "catalog">();
  const { toast, notify } = useToast();
  const editable = !quote || quote.status === "DRAFT";
  const { register, control, handleSubmit, formState, setValue } = useForm<Form>({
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

  const clientCreated = (c: Client) => {
    // L'option doit exister dans le DOM avant que le <select> ne la sélectionne.
    flushSync(() => setClients([...(clients ?? []), c].sort((a, b) => a.name.localeCompare(b.name))));
    setValue("clientId", c.id, { shouldDirty: true });
    setDrawer(undefined);
  };
  const insert = (item: CatalogItem) => {
    append({ type: item.type, label: item.label, quantity: "1", unitPrice: price(item.unitPriceCents), vatRate: fromInt(item.vatRateBp, 100), discount: "0" });
    notify({ text: `« ${item.label} » ajouté au devis` });
  };
  const saveAsTemplate = async (l: Line) => {
    try {
      const item = await api<CatalogItem>("/catalog", { json: { type: l.type, label: l.label, unitPriceCents: num(l.unitPrice || "0", 100), vatRateBp: num(l.vatRate, 100) } });
      setCatalog([...(catalog ?? []), item].sort((a, b) => a.label.localeCompare(b.label)));
      notify({ text: `« ${item.label} » enregistré dans le catalogue` });
    } catch (e) {
      notify({ text: (e as Error).message, error: true });
    }
  };
  const removeTemplate = async (item: CatalogItem) => {
    try {
      await api(`/catalog/${item.id}`, { method: "DELETE" });
      setCatalog(catalog?.filter((c) => c.id !== item.id));
    } catch (e) {
      notify({ text: (e as Error).message, error: true });
    }
  };

  return (
    <>
    <form onSubmit={save} className="grid gap-6 xl:grid-cols-[1fr_20rem]" noValidate>
      <fieldset disabled={!editable} className="flex min-w-0 flex-col gap-4">
        <div className="card grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="label" htmlFor="title">Titre</label>
            <input id="title" className="input" {...register("title", { required: true })} />
          </div>
          <div>
            <label className="label" htmlFor="clientId">Client</label>
            <div className="flex gap-2">
              <select id="clientId" className="input" {...register("clientId", { required: true })}>
                <option value="">Choisir…</option>
                {/* Même clé avant/après chargement : l'option choisie reste sélectionnée. */}
                {(clients ?? (quote ? [quote.client] : [])).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              {editable && (
                <button type="button" className="btn shrink-0 px-3" aria-label="Nouveau client" title="Nouveau client" onClick={() => setDrawer("client")}><UserPlus className="size-4.5" /></button>
              )}
            </div>
          </div>
          <div>
            <label className="label" htmlFor="validUntil">Valable jusqu&apos;au</label>
            <input id="validUntil" type="date" className="input" {...register("validUntil")} />
          </div>
        </div>

        {/* Conteneur étroit (< 52rem : mobile, 1024–1440 px avec les barres latérales) : chaque ligne devient une fiche empilée, sans défilement horizontal. */}
        <div className="card @container p-0">
          <table className="lines-table w-full text-sm @max-[52rem]:block [&_.input]:px-2">
            <thead className="bg-slate-50 text-left whitespace-nowrap text-slate-700 @max-[52rem]:hidden">
              <tr>
                <th className="p-2 font-medium">Désignation</th>
                <th className="w-32 p-2 font-medium">Type</th>
                <th className="w-16 p-2 font-medium">Qté</th>
                <th className="w-24 p-2 font-medium">PU HT €</th>
                <th className="w-20 p-2 font-medium">TVA</th>
                <th className="w-16 p-2 font-medium">Remise %</th>
                <th className="w-24 p-2 text-right font-medium">Total HT</th>
                <th className="w-22" />
              </tr>
            </thead>
            <tbody className="@max-[52rem]:block">
              {fields.map((field, i) => (
                <tr key={field.id} className="border-t border-slate-100 @max-[52rem]:grid @max-xl:grid-cols-6 @xl:grid-cols-12 @max-[52rem]:gap-x-2 @max-[52rem]:gap-y-3 @max-[52rem]:p-4 @max-[52rem]:first:border-t-0 [&>td]:@max-[52rem]:p-0">
                  <td className="p-1 @max-xl:col-span-6 @xl:col-span-12" data-label={`Ligne ${i + 1}`}><input aria-label="Désignation" className="input" {...register(`items.${i}.label`)} /></td>
                  <td className="p-1 @max-xl:col-span-4 @xl:col-span-3" data-label="Type">
                    <select aria-label="Type" className="input" {...register(`items.${i}.type`)}>
                      <option value="LABOR">Main-d&apos;œuvre</option>
                      <option value="MATERIAL">Matériel</option>
                    </select>
                  </td>
                  <td className="p-1 @max-xl:col-span-2 @xl:col-span-2" data-label="Qté"><input aria-label="Quantité" inputMode="decimal" className="input" {...register(`items.${i}.quantity`)} /></td>
                  <td className="p-1 @max-xl:col-span-2 @xl:col-span-3" data-label="PU HT €"><input aria-label="Prix unitaire HT" inputMode="decimal" className="input" {...register(`items.${i}.unitPrice`)} /></td>
                  <td className="p-1 @max-xl:col-span-2 @xl:col-span-2" data-label="TVA">
                    <select aria-label="TVA" className="input" {...register(`items.${i}.vatRate`)}>
                      {VAT_RATES_BP.map((bp) => <option key={bp} value={fromInt(bp, 100)}>{vatLabels[bp]}</option>)}
                    </select>
                  </td>
                  <td className="p-1 @max-xl:col-span-2 @xl:col-span-2" data-label="Remise %"><input aria-label="Remise ligne" inputMode="decimal" className="input" {...register(`items.${i}.discount`)} /></td>
                  <td className="p-2 text-right tabular-nums @max-xl:col-span-4 @xl:col-span-8 @max-[52rem]:self-center @max-[52rem]:text-left @max-[52rem]:text-base @max-[52rem]:font-semibold">
                    <span className="text-sm font-normal text-slate-700 @min-[52rem]:hidden">Total HT </span>
                    {totals ? eur(totals.lineTotalsHtCents[i] ?? 0) : "—"}
                  </td>
                  <td className="p-1 @max-xl:col-span-2 @xl:col-span-4 @max-[52rem]:flex @max-[52rem]:justify-end">
                    {editable && (
                      <span className="flex justify-end">
                        <button type="button" aria-label="Enregistrer la ligne dans le catalogue" title="Enregistrer comme modèle" className="btn btn-ghost min-h-11 px-2.5 text-slate-500 hover:text-brand-700" disabled={!values.items?.[i]?.label?.trim()} onClick={() => void saveAsTemplate(values.items[i]!)}><BookmarkPlus className="size-4.5" /></button>
                        {fields.length > 1 && (
                          <button type="button" aria-label="Supprimer la ligne" className="btn btn-ghost min-h-11 px-2.5 text-slate-500 hover:text-red-700" onClick={() => remove(i)}><Trash2 className="size-4.5" /></button>
                        )}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {editable && (
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn" onClick={() => append(emptyLine)}><Plus className="size-4.5" /> Ajouter une ligne</button>
            <button type="button" className="btn" onClick={() => setDrawer("catalog")}><Library className="size-4.5" /> Depuis le catalogue</button>
          </div>
        )}
      </fieldset>

      <aside className="flex flex-col gap-4 xl:sticky xl:top-10 xl:self-start">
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
            <button className="btn btn-primary hidden xl:flex" aria-busy={formState.isSubmitting} disabled={formState.isSubmitting}>
              {quote ? "Enregistrer" : "Créer le devis"}
            </button>
          )}
        </div>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {actions}
      </aside>

      {/* Sous xl : total et enregistrement toujours à portée, collés en bas du formulaire. */}
      <div className="sticky bottom-(--dock) -mx-4 flex items-center gap-4 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:-mx-8 sm:px-8 xl:hidden">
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
    {/* Hors du <form> de l'éditeur : le formulaire client ne doit pas s'y imbriquer. */}
    <Drawer open={drawer === "client"} onClose={() => setDrawer(undefined)} title="Nouveau client">
      {drawer === "client" && <ClientForm onSaved={clientCreated} />}
    </Drawer>
    <Drawer open={drawer === "catalog"} onClose={() => setDrawer(undefined)} title="Catalogue">
      {!catalog?.length ? (
        <p className="text-sm text-slate-600">Catalogue vide : enregistrez une ligne de devis comme modèle avec l&apos;icône <BookmarkPlus aria-label="signet" className="inline size-4" />.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-slate-100">
          {catalog.map((item) => (
            <li key={item.id} className="flex items-center gap-2 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{item.label}</p>
                <p className="text-sm text-slate-600 tabular-nums">{item.type === "LABOR" ? "Main-d’œuvre" : "Matériel"} · {eur(item.unitPriceCents)} HT · TVA {pct(item.vatRateBp)}</p>
              </div>
              <button type="button" className="btn min-h-10 px-3" onClick={() => insert(item)}>Insérer</button>
              <button type="button" className="btn btn-ghost min-h-10 px-2.5 text-slate-500 hover:text-red-700" aria-label={`Retirer « ${item.label} » du catalogue`} onClick={() => void removeTemplate(item)}><Trash2 className="size-4.5" /></button>
            </li>
          ))}
        </ul>
      )}
    </Drawer>
    {toast}
    </>
  );
}

type PaymentBody = { method: RecordDepositInput["method"]; paidAt?: string; reference?: string };

/**
 * Saisie d'un encaissement (acompte ou facture). Pas de <form> : QuoteActions est rendu dans le formulaire
 * de l'éditeur, et les formulaires ne s'imbriquent pas.
 */
function PaymentFields({ id, legend, action, busy, disabled, onSubmit }: { id: string; legend: string; action: string; busy: boolean; disabled: boolean; onSubmit: (body: PaymentBody) => void }) {
  const ref = useRef<HTMLFieldSetElement>(null);
  const submit = () => {
    const field = (name: string) => (ref.current?.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement).value;
    onSubmit({ method: field("method") as PaymentBody["method"], paidAt: field("paidAt") || undefined, reference: field("reference") || undefined });
  };
  return (
    <fieldset
      ref={ref}
      className="flex flex-col gap-2 rounded-lg border border-slate-200 p-3"
      // Entrée dans un champ enregistre l'encaissement au lieu de soumettre le formulaire de l'éditeur.
      onKeyDown={(e) => { if (e.key === "Enter" && e.target instanceof HTMLInputElement) { e.preventDefault(); if (!disabled) submit(); } }}
    >
      <legend className="text-sm font-semibold">{legend}</legend>
      <label className="label" htmlFor={`${id}-method`}>Mode de règlement</label>
      <select id={`${id}-method`} name="method" className="input" defaultValue="TRANSFER">
        {(["TRANSFER", "CHECK", "CASH"] as const).map((m) => <option key={m} value={m}>{depositMethodLabels[m]}</option>)}
      </select>
      <label className="label" htmlFor={`${id}-date`}>Reçu le (optionnel)</label>
      <input id={`${id}-date`} name="paidAt" type="date" className="input" max={new Date().toISOString().slice(0, 10)} />
      <label className="label" htmlFor={`${id}-ref`}>Référence (optionnel)</label>
      <input id={`${id}-ref`} name="reference" className="input" maxLength={120} placeholder="N° de chèque, libellé du virement…" />
      <button type="button" className="btn btn-primary" aria-busy={busy} disabled={disabled} onClick={submit}><Banknote className="size-4.5" /> {action}</button>
    </fieldset>
  );
}

const paymentTrace = (paidAt: string, method?: RecordDepositInput["method"] | "STRIPE" | null, reference?: string | null) =>
  `${date(paidAt)}${method ? ` (${depositMethodLabels[method]}${reference ? `, ${reference}` : ""})` : ""}`;

export function QuoteActions({ quote, onChange }: { quote: Quote; onChange?: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string>();
  const { toast, notify } = useToast();
  const { data: invoices, reload: reloadInvoices } = useApi<Invoice[]>("/invoices");
  const mine = invoices?.filter((i) => i.quoteId === quote.id) ?? [];
  // Facture en cours ; les factures annulées et leurs avoirs restent consultables en PDF.
  const invoice = mine.find((i) => i.kind === "INVOICE" && i.status !== "CANCELLED");
  const history = mine.filter((i) => i !== invoice);

  type Feedback = Parameters<typeof notify>[0];
  const run = (name: string, action: () => Promise<Feedback | void>, confirmText?: string) => () => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(name);
    action()
      .then((t) => { if (t) notify(t); onChange?.(); reloadInvoices(); }, (e: Error) => notify({ text: e.message, error: true }))
      .finally(() => setBusy(undefined));
  };
  const setStatus = (status: "IN_PROGRESS" | "DECLINED" | "CANCELLED", text: string) => async () => {
    await api(`/quotes/${quote.id}/status`, { method: "PATCH", json: { status } });
    return { text };
  };

  const share = run("share", async () => {
    const { url, emailSent } = await api<{ url: string; emailSent: boolean }>(`/quotes/${quote.id}/share`, { method: "POST" });
    const copied = await navigator.clipboard.writeText(url).then(() => true, () => false);
    const sent = emailSent ? " et envoyé au client" : "";
    // Sans presse-papiers, le lien reste affiché jusqu'à ce que l'artisan le copie.
    // Le serveur révoque les liens précédents à chaque partage : seul le dernier ouvre le portail.
    return copied ? { text: `Lien copié${sent}, les anciens liens sont révoqués` } : { text: `Lien de partage${sent} (anciens liens révoqués) : ${url}`, sticky: true };
  });
  const start = run("start", setStatus("IN_PROGRESS", "Chantier démarré"));
  const decline = run("decline", setStatus("DECLINED", "Devis marqué refusé"), "Marquer ce devis comme refusé par le client ?");
  const cancel = run("cancel", setStatus("CANCELLED", "Devis annulé"), "Annuler ce devis ? Il restera consultable mais ne pourra plus avancer.");
  const duplicate = run("duplicate", async () => {
    const copy = await api<Quote>(`/quotes/${quote.id}/duplicate`, { method: "POST" });
    router.push(`/dashboard/quotes/${copy.id}`);
  });
  const remove = run("remove", async () => {
    await api(`/quotes/${quote.id}`, { method: "DELETE" });
    router.replace("/dashboard/quotes");
  }, "Supprimer définitivement ce brouillon ?");
  const recordDeposit = (body: PaymentBody) => run("deposit", async () => {
    await api(`/quotes/${quote.id}/deposit`, { method: "POST", json: body });
    return { text: "Acompte enregistré" };
  })();
  const convert = run("convert", async () => {
    const created = await api<Invoice>(`/quotes/${quote.id}/convert-to-invoice`, { method: "POST" });
    return { text: `Facture ${created.reference} émise` };
  });
  const markPaid = (body: PaymentBody) => run("paid", async () => {
    await api(`/invoices/${invoice!.id}/payment`, { method: "POST", json: body });
    return { text: `Facture ${invoice!.reference} encaissée` };
  })();
  const remind = run("remind", async () => {
    await api(`/invoices/${invoice!.id}/reminders`, { method: "POST" });
    return { text: "Relance envoyée au client" };
  });
  // Facture ou avoir B2B : même dépôt sur la Plateforme Agréée.
  const transmit = (target: Invoice) => run(`transmit-${target.id}`, async () => {
    const sent = await api<Invoice>(`/invoices/${target.id}/e-invoice`, { method: "POST" });
    const label = sent.kind === "CREDIT_NOTE" ? `Avoir ${sent.reference} transmis` : `Facture ${sent.reference} transmise`;
    return { text: `${label} à la PA de démo (flux ${sent.eInvoiceFlowId})` };
  })();
  const creditNote = run("credit", async () => {
    const created = await api<Invoice>(`/invoices/${invoice!.id}/credit-note`, { method: "POST" });
    return { text: `Avoir ${created.reference} émis : la facture est annulée, le devis peut être refacturé` };
  }, "Émettre un avoir qui annule intégralement cette facture ? La facture est conservée, marquée annulée.");

  // Une seule action principale : l'étape suivante du devis.
  const canStart = canTransitionQuote(quote.status, "IN_PROGRESS", quote);
  const awaitingDeposit = quote.status === "SIGNED" && quote.depositCents > 0;
  // Facturable dès la signature (acompte réglé s'il y en a un) : règle partagée avec l'API.
  const canConvert = canTransitionQuote(quote.status, "INVOICED", quote) && !invoice;
  const canCancel = canTransitionQuote(quote.status, "CANCELLED", quote);
  const closed = quote.status === "DECLINED" || quote.status === "CANCELLED";
  const shareFirst = !canStart && !canConvert && !invoice && !awaitingDeposit && !closed;
  const overdue = invoice && isOverdue(invoice);

  return (
    <section aria-label="Actions" className="card flex flex-col gap-2">
      <h2 className="mb-1 font-bold">Actions</h2>
      {awaitingDeposit && (
        <PaymentFields id="deposit" legend={`Acompte de ${eur(quote.depositCents)} attendu`} action="Marquer l'acompte reçu" busy={busy === "deposit"} disabled={!!busy} onSubmit={recordDeposit} />
      )}
      {quote.depositPaidAt && <p className="text-sm text-slate-600">Acompte reçu le {paymentTrace(quote.depositPaidAt, quote.depositMethod, quote.depositReference)}</p>}
      {canStart && <button type="button" className="btn btn-primary" aria-busy={busy === "start"} disabled={!!busy} onClick={start}><HardHat className="size-4.5" /> Démarrer le chantier</button>}
      {!closed && <button type="button" className={`btn ${shareFirst ? "btn-primary" : ""}`} aria-busy={busy === "share"} disabled={!!busy} onClick={share}><Share2 className="size-4.5" /> Partager le lien client</button>}
      <a className="btn" href={`/api/quotes/${quote.id}/pdf`} download><FileDown className="size-4.5" /> PDF du devis</a>

      {invoice ? (
        <div className="flex flex-col gap-2 rounded-lg border border-slate-200 p-3">
          <p className="flex items-center justify-between gap-2 text-sm font-semibold">
            Facture {invoice.reference}
            <span className="flex gap-1.5">
              {overdue && <StatusBadge tone="red">En retard</StatusBadge>}
              <StatusBadge tone="teal">Conforme Factur-X</StatusBadge>
            </span>
          </p>
          <p className={`text-sm ${invoice.eInvoiceStatus === "REFUSED" || invoice.eInvoiceStatus === "ERROR" ? "text-red-700" : "text-slate-600"}`}>
            {eInvoiceStatusLabels[invoice.eInvoiceStatus]}
            {invoice.eInvoiceStatusReason && ` : ${invoice.eInvoiceStatusReason}`}
          </p>
          <p className="text-sm text-slate-600">
            {invoice.status === "PAID" && invoice.paidAt
              ? `Payée le ${paymentTrace(invoice.paidAt, invoice.paymentMethod, invoice.paymentReference)}`
              : `${eur(invoice.amountDueCents)} à encaisser avant le ${date(invoice.dueAt)}`}
            {invoice.reminderCount > 0 && ` · ${invoice.reminderCount} relance${invoice.reminderCount > 1 ? "s" : ""}, dernière le ${date(invoice.lastReminderAt)}`}
          </p>
          <a className="btn" href={`/api/invoices/${invoice.id}/pdf`} download><Receipt className="size-4.5" /> PDF de la facture</a>
          <a className="btn btn-ghost text-slate-600" href={`/api/invoices/${invoice.id}/facturx-xml`} target="_blank" rel="noopener"><FileCode className="size-4.5" /> XML Factur-X</a>
          {invoice.eInvoiceStatus === "READY" && (
            <button type="button" className="btn" aria-busy={busy === `transmit-${invoice.id}`} disabled={!!busy} onClick={() => transmit(invoice)}><Send className="size-4.5" /> Transmettre (PA Démo)</button>
          )}
          {invoice.status === "UNPAID" && (
            <>
              <button type="button" className={`btn ${overdue ? "btn-primary" : ""}`} aria-busy={busy === "remind"} disabled={!!busy} onClick={remind}><Mail className="size-4.5" /> Envoyer une relance</button>
              <PaymentFields id="invoice-payment" legend="Encaissement" action="Marquer comme payée" busy={busy === "paid"} disabled={!!busy} onSubmit={markPaid} />
              <button type="button" className="btn btn-ghost text-slate-600" aria-busy={busy === "credit"} disabled={!!busy} onClick={creditNote}><ReceiptText className="size-4.5" /> Annuler par un avoir</button>
            </>
          )}
        </div>
      ) : (
        !closed && (
          <>
            <button type="button" className={`btn ${canConvert ? "btn-primary" : ""}`} aria-busy={busy === "convert"} disabled={!!busy || !canConvert} aria-describedby={canConvert ? undefined : "convert-hint"} onClick={convert}>
              <Receipt className="size-4.5" /> Convertir en facture
            </button>
            {!canConvert && <p id="convert-hint" className="text-xs text-slate-500">{awaitingDeposit ? "Disponible une fois l'acompte reçu" : "Disponible une fois le devis signé"}</p>}
          </>
        )
      )}
      {history.map((i) => (
        <div key={i.id} className="flex items-center justify-between gap-2">
          <a className="flex items-center gap-2 text-sm text-slate-600 hover:text-slate-950" href={`/api/invoices/${i.id}/pdf`} download>
            <FileDown className="size-4" /> {i.kind === "CREDIT_NOTE" ? "Avoir" : "Facture annulée"} {i.reference}
          </a>
          {i.kind === "CREDIT_NOTE" && i.eInvoiceStatus === "READY" && (
            <button type="button" className="btn btn-ghost text-slate-600" aria-busy={busy === `transmit-${i.id}`} disabled={!!busy} onClick={() => transmit(i)}>
              <Send className="size-4" /> Transmettre (PA Démo)
            </button>
          )}
        </div>
      ))}

      <div className="mt-2 flex flex-col gap-2 border-t border-slate-100 pt-3">
        <button type="button" className="btn" aria-busy={busy === "duplicate"} disabled={!!busy} onClick={duplicate}><Copy className="size-4.5" /> Dupliquer</button>
        {quote.status === "SENT" && <button type="button" className="btn" aria-busy={busy === "decline"} disabled={!!busy} onClick={decline}><ThumbsDown className="size-4.5" /> Marquer refusé</button>}
        {canCancel && <button type="button" className="btn btn-ghost text-red-700" aria-busy={busy === "cancel"} disabled={!!busy} onClick={cancel}><Ban className="size-4.5" /> Annuler le devis</button>}
        {quote.status === "DRAFT" && <button type="button" className="btn btn-ghost text-red-700" aria-busy={busy === "remove"} disabled={!!busy} onClick={remove}><Trash2 className="size-4.5" /> Supprimer le brouillon</button>}
      </div>
      {toast}
    </section>
  );
}
