"use client";
import { use, useState } from "react";
import { PhotoGallery } from "@/components/PhotoGallery";
import { useApi } from "@/hooks/useApi";
import { api, date, eur, pct } from "@/lib/api";
import { quoteStatusLabels } from "@/lib/labels";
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

  if (error) return <p role="alert" className="card text-red-700">{error}</p>;
  if (!q) return <p className="text-stone-500">Chargement de votre devis…</p>;
  const photos = q.interventions.flatMap((i) => i.photos);

  return (
    <div className="flex flex-col gap-6">
      <header>
        <p className="text-sm font-semibold text-amber-700">{q.organization.name}</p>
        <h1 className="text-2xl font-semibold tracking-tight">{q.title}</h1>
        <p className="text-stone-600">
          Pour {q.client.name} · {quoteStatusLabels[q.status]}
          {q.validUntil && ` · valable jusqu'au ${date(q.validUntil)}`}
        </p>
      </header>

      {deposit === "success" && !q.depositPaidAt && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-emerald-900">Paiement reçu, confirmation en cours. Rechargez la page dans un instant.</p>}
      {deposit === "cancel" && <p role="status" className="rounded-lg bg-stone-100 p-3">Paiement annulé, rien n&apos;a été débité.</p>}

      <section className="card overflow-x-auto p-0">
        <table className="w-full min-w-[32rem] text-sm">
          <thead className="bg-stone-50 text-left text-stone-600">
            <tr><th className="p-3 font-medium">Désignation</th><th className="p-3 text-right font-medium">Qté</th><th className="p-3 text-right font-medium">PU HT</th><th className="p-3 text-right font-medium">TVA</th><th className="p-3 text-right font-medium">Total HT</th></tr>
          </thead>
          <tbody className="tabular-nums">
            {q.items.map((i, n) => (
              <tr key={n} className="border-t border-stone-100">
                <td className="p-3">{i.label}{i.discountBp > 0 && <span className="text-stone-500"> (remise {pct(i.discountBp)})</span>}</td>
                <td className="p-3 text-right">{(i.quantityMilli / 1000).toLocaleString("fr-FR")}</td>
                <td className="p-3 text-right">{eur(i.unitPriceCents)}</td>
                <td className="p-3 text-right">{pct(i.vatRateBp)}</td>
                <td className="p-3 text-right">{eur(i.totalHtCents ?? 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <dl className="ml-auto grid max-w-xs grid-cols-[1fr_auto] gap-x-6 gap-y-1 p-4 text-sm tabular-nums">
          {q.globalDiscountBp > 0 && (<><dt>Remise globale</dt><dd className="text-right">{pct(q.globalDiscountBp)}</dd></>)}
          <dt>Total HT</dt><dd className="text-right">{eur(q.totalHtCents)}</dd>
          <dt>TVA</dt><dd className="text-right">{eur(q.totalVatCents)}</dd>
          <dt className="text-base font-semibold">Total TTC</dt><dd className="text-right text-base font-semibold">{eur(q.totalTtcCents)}</dd>
          <dt>Acompte ({pct(q.depositRateBp)})</dt><dd className="text-right">{eur(q.depositCents)}</dd>
        </dl>
      </section>

      {q.status === "SENT" ? (
        <section className="card flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Signer le devis</h2>
          <label className="label" htmlFor="signerName">Nom et prénom du signataire</label>
          <input id="signerName" className="input" autoComplete="name" value={signerName} onChange={(e) => setSignerName(e.target.value)} />
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" className="mt-1 size-5" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            J&apos;accepte ce devis et le signe électroniquement. Ma signature est horodatée et a la même valeur qu&apos;une signature manuscrite.
          </label>
          <button className="btn btn-primary min-h-12" disabled={busy || !signerName.trim() || !consent} onClick={sign}>Signer le devis</button>
        </section>
      ) : (
        q.signedAt && <p className="card">Signé par <strong>{q.signerName}</strong> le {date(q.signedAt)}.</p>
      )}

      {q.status === "SIGNED" && q.depositCents > 0 && (
        <button className="btn btn-accent min-h-14 text-lg" disabled={busy} onClick={pay}>Payer l&apos;acompte de {eur(q.depositCents)} (Stripe)</button>
      )}
      {q.depositPaidAt && <p className="card">Acompte réglé le {date(q.depositPaidAt)}. Merci !</p>}
      {message && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{message}</p>}

      {photos.length > 0 && (
        <section className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold">Avancement du chantier</h2>
          {(["BEFORE", "AFTER"] as const).map((type) => (
            <div key={type}>
              <h3 className="mb-2 font-medium text-stone-700">{type === "BEFORE" ? "Avant" : "Après"}</h3>
              <PhotoGallery photos={photos.filter((p) => p.type === type)} />
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
