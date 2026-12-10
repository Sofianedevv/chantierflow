"use client";
import { Camera, CircleCheck, CreditCard, FileDown, FileText, Lock, Mail, MapPin, Phone, Signature, ThumbsDown } from "lucide-react";
import { use, useState } from "react";
import { BeforeAfter } from "@/components/PhotoGallery";
import { ErrorNote, Loading, StatusBadge } from "@/components/States";
import { useApi } from "@/hooks/useApi";
import { api, date, eur, pct } from "@/lib/api";
import { quoteStatusLabels, quoteStatusTones } from "@/lib/labels";
import type { Organization, Photo, Quote, QuoteItem } from "@/lib/types";

type PortalQuote = Omit<Quote, "client" | "items" | "clientId"> & {
  subtotalHtCents: number;
  totalHtCents: number;
  totalVatCents: number;
  signedAt: string | null;
  signerName: string | null;
  depositPaidAt: string | null;
  declinedAt: string | null;
  declineReason: string | null;
  organization: Omit<Organization, "eInvoiceAddress" | "iban" | "bic" | "paymentTermDays" | "earlyPaymentDiscount" | "latePenaltyRate" | "recoveryFeeEuros">;
  client: { name: string };
  items: QuoteItem[];
  interventions: { photos: Photo[] }[];
};

export function ClientPortal({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { token } = use(params);
  const { deposit } = use(searchParams);
  const { data: q, error, setData } = useApi<PortalQuote>(`/portal/${token}`);
  const [signerName, setSignerName] = useState("");
  const [consent, setConsent] = useState(false);
  const [message, setMessage] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");

  const act = (action: () => Promise<void>) => {
    setBusy(true);
    setMessage(undefined);
    action().catch((e: Error) => setMessage(e.message)).finally(() => setBusy(false));
  };
  const sign = () => act(async () => setData(await api<PortalQuote>(`/portal/${token}/sign`, { json: { signerName, consent } })));
  const decline = () => act(async () => setData(await api<PortalQuote>(`/portal/${token}/decline`, { json: { reason: reason.trim() || undefined } })));
  const pay = () =>
    act(async () => {
      const { url } = await api<{ url: string }>(`/portal/${token}/checkout-deposit`, { method: "POST" });
      window.location.href = url;
    });

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!q) return <Loading />;
  const photos = q.interventions.flatMap((i) => i.photos);
  const qty = (i: QuoteItem) => (i.quantityMilli / 1000).toLocaleString("fr-FR");
  const org = q.organization;

  return (
    <div className="flex flex-col gap-6">
      {deposit === "success" && !q.depositPaidAt && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">Paiement reçu, confirmation en cours. Rechargez la page dans un instant.</p>}
      {deposit === "cancel" && <p role="status" className="rounded-lg border border-slate-200 bg-white p-3">Paiement annulé, rien n&apos;a été débité</p>}

      {/* Le devis présenté comme un document : en-tête émetteur, parties, lignes, totaux. */}
      <article className="card overflow-hidden p-0">
        <header className="flex flex-col gap-6 border-b border-slate-200 p-5 sm:p-8">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              {org.logoUrl ? (
                // URL signée temporaire : <img> simple. Le nom suit, le logo est décoratif.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={org.logoUrl} alt="" className="h-12 max-w-32 object-contain" />
              ) : (
                <span aria-hidden className="grid size-12 place-items-center rounded-xl bg-brand-600 text-xl font-bold text-white">{q.organization.name.charAt(0)}</span>
              )}
              <div>
                <p className="text-lg font-bold text-slate-950">{q.organization.name}</p>
                <p className="flex items-center gap-1.5 text-sm text-slate-600"><FileText className="size-4" /> Devis</p>
              </div>
            </div>
            <StatusBadge tone={quoteStatusTones[q.status]}>{quoteStatusLabels[q.status]}</StatusBadge>
          </div>
          {/* Coordonnées de l'émetteur : le client sait qui contacter et avec qui il contracte. */}
          <address className="grid gap-x-6 gap-y-1.5 text-sm text-slate-700 not-italic sm:grid-cols-2">
            {org.address && <p className="flex items-start gap-2"><MapPin aria-hidden className="mt-0.5 size-4 shrink-0 text-slate-500" />{org.address}</p>}
            {org.phone && <a className="flex items-center gap-2 hover:text-slate-950" href={`tel:${org.phone.replace(/\s/g, "")}`}><Phone aria-hidden className="size-4 shrink-0 text-slate-500" />{org.phone}</a>}
            {org.email && <a className="flex items-center gap-2 break-all hover:text-slate-950" href={`mailto:${org.email}`}><Mail aria-hidden className="size-4 shrink-0 text-slate-500" />{org.email}</a>}
            {(org.legalForm || org.siret) && <p className="tabular-nums">{[org.legalForm, org.siret && `SIRET ${org.siret}`].filter(Boolean).join(" · ")}</p>}
            {org.vatNumber && <p className="tabular-nums">TVA intracommunautaire {org.vatNumber}</p>}
          </address>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h1 className="text-2xl font-bold sm:text-3xl">{q.title}</h1>
            <a className="btn shrink-0" href={`/api/portal/${token}/pdf`} download><FileDown className="size-4.5" /> Télécharger le PDF</a>
          </div>
          <dl className="grid grid-cols-2 gap-4 rounded-lg bg-slate-50 p-4 text-sm">
            <div><dt className="text-slate-500">Client</dt><dd className="font-semibold text-slate-950">{q.client.name}</dd></div>
            <div><dt className="text-slate-500">Valable jusqu&apos;au</dt><dd className="font-semibold text-slate-950 tabular-nums">{date(q.validUntil)}</dd></div>
          </dl>
        </header>
        {/* Mobile : lignes empilées, sans défilement horizontal. */}
        <ul className="divide-y divide-slate-100 text-sm tabular-nums sm:hidden">
          {q.items.map((i, n) => (
            <li key={n} className="flex justify-between gap-4 p-4">
              <div>
                <p className="text-base text-slate-900">{i.label}</p>
                <p className="mt-1 text-slate-600">
                  {qty(i)} × {eur(i.unitPriceCents)} HT · TVA {pct(i.vatRateBp)}
                  {i.discountBp > 0 && ` · remise ${pct(i.discountBp)}`}
                </p>
              </div>
              <p className="shrink-0 text-base">{eur(i.totalHtCents ?? 0)}</p>
            </li>
          ))}
        </ul>
        <table className="data-table hidden sm:table">
          <thead>
            <tr><th>Désignation</th><th className="num">Qté</th><th className="num">PU HT</th><th className="num">TVA</th><th className="num">Total HT</th></tr>
          </thead>
          <tbody>
            {q.items.map((i, n) => (
              <tr key={n}>
                <td>{i.label}{i.discountBp > 0 && <span className="text-slate-600"> (remise {pct(i.discountBp)})</span>}</td>
                <td className="num">{qty(i)}</td>
                <td className="num">{eur(i.unitPriceCents)}</td>
                <td className="num">{pct(i.vatRateBp)}</td>
                <td className="num">{eur(i.totalHtCents ?? 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="border-t border-slate-200 bg-slate-50 p-5 sm:p-8">
          <dl className="ml-auto grid max-w-sm grid-cols-[1fr_auto] gap-x-6 gap-y-1.5 text-sm text-slate-700 tabular-nums [&_dd]:text-right">
            {q.globalDiscountBp > 0 && (<><dt>Remise globale</dt><dd>{pct(q.globalDiscountBp)}</dd></>)}
            <dt>Total HT</dt><dd>{eur(q.totalHtCents)}</dd>
            <dt>TVA</dt><dd>{eur(q.totalVatCents)}</dd>
            <div className="col-span-2 my-2 border-t border-slate-200" />
            <dt className="self-baseline text-base font-semibold text-slate-950">Total TTC</dt>
            <dd className="self-baseline text-2xl font-bold tracking-tight text-slate-950">{eur(q.totalTtcCents)}</dd>
            {q.depositCents > 0 && (<><dt>Acompte à la signature ({pct(q.depositRateBp)})</dt><dd className="font-semibold text-slate-950">{eur(q.depositCents)}</dd></>)}
          </dl>
        </div>
        <LegalFooter org={org} totalVatCents={q.totalVatCents} />
      </article>

      {q.status === "SENT" ? (
        <section className="card flex flex-col gap-5 border-brand-100 p-5 ring-4 ring-brand-50 sm:p-8">
          <div>
            <h2 className="flex items-center gap-2 text-xl font-bold"><Signature className="size-5 text-brand-600" /> Bon pour accord</h2>
            <p className="mt-1 text-sm text-slate-700">Signez en ligne en deux étapes. {q.depositCents > 0 && <>Vous pourrez ensuite régler l&apos;acompte de <span className="tabular-nums">{eur(q.depositCents)}</span>.</>}</p>
          </div>
          <div>
            <label className="label" htmlFor="signerName">1. Nom et prénom du signataire</label>
            <input id="signerName" className="input min-h-14 text-lg" autoComplete="name" enterKeyHint="done" value={signerName} onChange={(e) => setSignerName(e.target.value)} />
            {/* Aperçu de la signature : rend visible ce qui sera horodaté. */}
            <div aria-hidden className="mt-3 flex min-h-24 flex-col justify-end rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 px-4 pt-3 pb-2">
              <p className={`truncate font-[cursive] text-3xl ${signerName.trim() ? "text-slate-950" : "text-slate-400"}`}>{signerName.trim() || "Votre signature"}</p>
              <p className="mt-1 border-t border-slate-300 pt-1 text-xs text-slate-500">Signature électronique · {new Date().toLocaleDateString("fr-FR")}</p>
            </div>
          </div>
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-4 text-sm text-slate-700 has-checked:border-brand-600 has-checked:bg-brand-50">
            <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-brand-600" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span><strong className="font-semibold text-slate-900">2. Bon pour accord</strong> — J&apos;accepte le présent devis et ses conditions. La validation vaut consentement électronique, horodaté avec enregistrement de mon adresse IP.</span>
          </label>
          <button className="btn btn-primary btn-lg" aria-busy={busy} disabled={busy || !signerName.trim() || !consent} onClick={sign}><Signature className="size-5" /> Signer le devis</button>
          <div className="border-t border-slate-100 pt-4">
            {declining ? (
              <div className="flex flex-col gap-3">
                <label className="label" htmlFor="declineReason">Motif du refus (facultatif)</label>
                <textarea id="declineReason" className="input min-h-24" maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
                <div className="flex flex-wrap gap-2">
                  <button className="btn border-red-200 text-red-700 hover:bg-red-50" aria-busy={busy} disabled={busy} onClick={decline}><ThumbsDown className="size-4.5" /> Confirmer le refus</button>
                  <button className="btn btn-ghost" disabled={busy} onClick={() => setDeclining(false)}>Annuler</button>
                </div>
              </div>
            ) : (
              <button className="btn btn-ghost text-slate-600" onClick={() => setDeclining(true)}><ThumbsDown className="size-4.5" /> Refuser le devis</button>
            )}
          </div>
        </section>
      ) : q.status === "DECLINED" ? (
        <section role="status" className="card border-red-200 bg-red-50 text-sm text-red-900">
          <p className="font-semibold">Vous avez refusé ce devis{q.declinedAt && <> le {date(q.declinedAt)}</>}.</p>
          {q.declineReason && <p className="mt-1">Motif : « {q.declineReason} »</p>}
          <p className="mt-1">{org.name} en a été informé.</p>
        </section>
      ) : (
        q.signedAt && (
          // Un seul encart de suivi : signature puis acompte, dans l'ordre du parcours.
          <section className="card p-0">
            <h2 className="flex items-center gap-2 border-b border-slate-100 px-5 py-3 font-bold sm:px-8"><CircleCheck className="size-4.5 text-emerald-600" /> Suivi</h2>
            <dl className="divide-y divide-slate-100 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 sm:px-8">
                <dt><StatusBadge tone="violet">Devis signé</StatusBadge></dt>
                <dd className="text-slate-700 tabular-nums">{q.signerName && <>par <strong className="font-medium text-slate-900">{q.signerName}</strong> </>}le {date(q.signedAt)}</dd>
              </div>
              {q.depositPaidAt && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 sm:px-8">
                  <dt><StatusBadge tone="emerald">Acompte réglé</StatusBadge></dt>
                  <dd className="text-slate-700 tabular-nums"><strong className="font-medium text-slate-900">{eur(q.depositCents)}</strong> le {date(q.depositPaidAt)}</dd>
                </div>
              )}
            </dl>
          </section>
        )
      )}

      {q.status === "SIGNED" && q.depositCents > 0 && (
        <section className="card flex flex-col gap-5 border-brand-100 p-5 ring-4 ring-brand-50 sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div>
            <h2 className="text-xl font-bold">Acompte pour lancer le chantier</h2>
            <p className="mt-1 text-4xl font-bold tracking-tight tabular-nums">{eur(q.depositCents)}</p>
            <p className="mt-2 flex items-start gap-1.5 text-sm text-slate-600"><Lock className="mt-0.5 size-4 shrink-0" /> Paiement par carte sécurisé par Stripe. Vos coordonnées bancaires ne transitent pas par l&apos;artisan.</p>
          </div>
          <button className="btn btn-primary btn-lg shrink-0" aria-busy={busy} disabled={busy} onClick={pay}><CreditCard className="size-5" /> Payer l&apos;acompte</button>
        </section>
      )}
      {message && <ErrorNote>{message}</ErrorNote>}

      {photos.length > 0 && (
        <section className="flex flex-col gap-4">
          <h2 className="flex items-center gap-2 text-lg font-bold"><Camera className="size-5 text-amber-600" /> Avancement du chantier</h2>
          <BeforeAfter photos={photos} />
        </section>
      )}
    </div>
  );
}

/** Mentions légales du devis, identiques à celles du PDF : franchise de TVA et assurance décennale. */
function LegalFooter({ org, totalVatCents }: { org: PortalQuote["organization"]; totalVatCents: number }) {
  const vatExempt = org.vatExempt && totalVatCents === 0;
  const decennial = org.decennialInsurer && org.decennialPolicyNumber;
  if (!vatExempt && !decennial) return null;
  return (
    <footer className="flex flex-col gap-1 border-t border-slate-200 px-5 py-4 text-xs text-slate-600 sm:px-8">
      {vatExempt && <p>TVA non applicable, art. 293 B du CGI.</p>}
      {decennial && (
        <p>
          Assurance responsabilité civile décennale : {org.decennialInsurer}, contrat n° {org.decennialPolicyNumber}
          {org.decennialCoverageZone && `, couverture géographique : ${org.decennialCoverageZone}`}.
        </p>
      )}
    </footer>
  );
}
