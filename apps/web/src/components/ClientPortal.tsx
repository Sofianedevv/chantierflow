"use client";
import { use, useState } from "react";
import { PhotoGallery } from "@/components/PhotoGallery";
import { ErrorNote, Loading, StatusDot } from "@/components/States";
import { useApi } from "@/hooks/useApi";
import { api, date, eur, pct } from "@/lib/api";
import { quoteStatusLabels, quoteStatusTones } from "@/lib/labels";
import type { Photo, Quote, QuoteItem } from "@/lib/types";

type PortalQuote = Omit<Quote, "client" | "items" | "clientId"> & {
  subtotalHtCents: number;
  totalHtCents: number;
  totalVatCents: number;
  signedAt: string | null;
  signerName: string | null;
  depositPaidAt: string | null;
  organization: { name: string };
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

  const act = (action: () => Promise<void>) => {
    setBusy(true);
    setMessage(undefined);
    action().catch((e: Error) => setMessage(e.message)).finally(() => setBusy(false));
  };
  const sign = () => act(async () => setData(await api<PortalQuote>(`/portal/${token}/sign`, { json: { signerName, consent } })));
  const pay = () =>
    act(async () => {
      const { url } = await api<{ url: string }>(`/portal/${token}/checkout-deposit`, { method: "POST" });
      window.location.href = url;
    });

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!q) return <Loading />;
  const photos = q.interventions.flatMap((i) => i.photos);
  const qty = (i: QuoteItem) => (i.quantityMilli / 1000).toLocaleString("fr-FR");

  return (
    <div className="flex flex-col gap-8">
      <header>
        <p className="text-sm font-medium text-stone-500">{q.organization.name}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">{q.title}</h1>
        <p className="mt-2 flex flex-wrap items-center gap-x-2 text-stone-600">
          <span className="inline-flex items-center gap-2">
            <StatusDot tone={quoteStatusTones[q.status]} />
            {quoteStatusLabels[q.status]}
          </span>
          <span className="text-stone-300">·</span>
          Pour {q.client.name}
          {q.validUntil && (<><span className="text-stone-300">·</span>valable jusqu&apos;au {date(q.validUntil)}</>)}
        </p>
      </header>

      {deposit === "success" && !q.depositPaidAt && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-emerald-900">Paiement reçu, confirmation en cours. Rechargez la page dans un instant.</p>}
      {deposit === "cancel" && <p role="status" className="rounded-lg bg-stone-100 p-3">Paiement annulé, rien n&apos;a été débité</p>}

      <section className="card overflow-hidden p-0">
        {/* Mobile : lignes empilées, sans défilement horizontal. */}
        <ul className="divide-y divide-stone-100 text-sm tabular-nums sm:hidden">
          {q.items.map((i, n) => (
            <li key={n} className="flex justify-between gap-4 p-4">
              <div>
                <p className="text-base text-stone-900">{i.label}</p>
                <p className="mt-1 text-stone-500">
                  {qty(i)} × {eur(i.unitPriceCents)} HT · TVA {pct(i.vatRateBp)}
                  {i.discountBp > 0 && ` · remise ${pct(i.discountBp)}`}
                </p>
              </div>
              <p className="shrink-0 text-base">{eur(i.totalHtCents ?? 0)}</p>
            </li>
          ))}
        </ul>
        <table className="hidden w-full text-sm sm:table">
          <thead className="bg-stone-50 text-left text-stone-600">
            <tr><th className="p-3 font-medium">Désignation</th><th className="p-3 text-right font-medium">Qté</th><th className="p-3 text-right font-medium">PU HT</th><th className="p-3 text-right font-medium">TVA</th><th className="p-3 text-right font-medium">Total HT</th></tr>
          </thead>
          <tbody className="tabular-nums">
            {q.items.map((i, n) => (
              <tr key={n} className="border-t border-stone-100">
                <td className="p-3">{i.label}{i.discountBp > 0 && <span className="text-stone-500"> (remise {pct(i.discountBp)})</span>}</td>
                <td className="p-3 text-right">{qty(i)}</td>
                <td className="p-3 text-right">{eur(i.unitPriceCents)}</td>
                <td className="p-3 text-right">{pct(i.vatRateBp)}</td>
                <td className="p-3 text-right">{eur(i.totalHtCents ?? 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="border-t border-stone-200 bg-stone-50 p-4 sm:p-6">
          <dl className="ml-auto grid max-w-sm grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm text-stone-600 tabular-nums">
            {q.globalDiscountBp > 0 && (<><dt>Remise globale</dt><dd className="text-right">{pct(q.globalDiscountBp)}</dd></>)}
            <dt>Total HT</dt><dd className="text-right">{eur(q.totalHtCents)}</dd>
            <dt>TVA</dt><dd className="text-right">{eur(q.totalVatCents)}</dd>
            <dt className="mt-3 self-baseline text-base font-medium text-stone-900">Total TTC</dt>
            <dd className="mt-3 self-baseline text-right text-2xl font-semibold text-stone-900">{eur(q.totalTtcCents)}</dd>
            <dt>Acompte ({pct(q.depositRateBp)})</dt><dd className="text-right font-medium text-stone-900">{eur(q.depositCents)}</dd>
          </dl>
        </div>
      </section>

      {q.status === "SENT" ? (
        <section className="card flex flex-col gap-4 sm:p-6">
          <h2 className="text-lg font-semibold">Signer le devis</h2>
          <div>
            <label className="label" htmlFor="signerName">Nom et prénom du signataire</label>
            <input id="signerName" className="input" autoComplete="name" value={signerName} onChange={(e) => setSignerName(e.target.value)} />
          </div>
          <label className="flex items-start gap-3 text-sm text-stone-700">
            <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-stone-900" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            J&apos;accepte ce devis et le signe électroniquement. Ma signature est horodatée et a la même valeur qu&apos;une signature manuscrite.
          </label>
          <button className="btn btn-primary min-h-12" disabled={busy || !signerName.trim() || !consent} onClick={sign}>Signer le devis</button>
        </section>
      ) : (
        q.signedAt && (
          <p className="card flex items-center gap-2">
            <StatusDot tone="done" />
            <span>Signé{q.signerName && <> par <strong className="font-medium">{q.signerName}</strong></>} le {date(q.signedAt)}</span>
          </p>
        )
      )}

      {q.status === "SIGNED" && q.depositCents > 0 && (
        <div className="flex flex-col gap-2">
          <button className="btn btn-accent min-h-14 text-lg" disabled={busy} onClick={pay}>Payer l&apos;acompte de {eur(q.depositCents)}</button>
          <p className="text-center text-sm text-stone-500">Paiement sécurisé par Stripe</p>
        </div>
      )}
      {q.depositPaidAt && (
        <p className="card flex items-center gap-2">
          <StatusDot tone="done" />
          Acompte réglé le {date(q.depositPaidAt)}, merci
        </p>
      )}
      {message && <ErrorNote>{message}</ErrorNote>}

      {photos.length > 0 && (
        <section className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold">Avancement du chantier</h2>
          {(["BEFORE", "AFTER"] as const).map((type) => (
            <div key={type}>
              <h3 className="mb-2 text-sm font-medium text-stone-600">{type === "BEFORE" ? "Avant" : "Après"}</h3>
              <PhotoGallery photos={photos.filter((p) => p.type === type)} />
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
