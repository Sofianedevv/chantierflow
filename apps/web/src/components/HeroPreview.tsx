"use client";
import { Bath, Camera, CircleCheck, CreditCard } from "lucide-react";
import { useState } from "react";
import { computeQuoteTotals, type QuoteItemInput } from "@chantierflow/shared";
import { eur, pct } from "@/lib/api";

// Devis fictif chiffré par le même moteur que l'éditeur et l'API (centimes, millièmes, points de base).
const items: QuoteItemInput[] = [
  { type: "LABOR", label: "Dépose baignoire et évacuation gravats", quantityMilli: 1000, unitPriceCents: 38000, vatRateBp: 1000 },
  { type: "MATERIAL", label: "Receveur extra-plat 90 × 120 posé", quantityMilli: 1000, unitPriceCents: 64000, vatRateBp: 1000 },
  { type: "MATERIAL", label: "Faïence murale grand format (m²)", quantityMilli: 12000, unitPriceCents: 5800, vatRateBp: 1000 },
  { type: "MATERIAL", label: "Sèche-serviettes (fourniture seule)", quantityMilli: 1000, unitPriceCents: 42000, vatRateBp: 2000 },
];
const totals = computeQuoteTotals({ items, depositRateBp: 3000 });

export function HeroPreview() {
  const [after, setAfter] = useState(true);
  return (
    <div className="relative">
      <div className="card p-0 shadow-xl shadow-slate-900/5">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <p className="text-xs font-medium text-slate-600">Devis <span className="tabular-nums">D-2026-0142</span></p>
            <p className="font-semibold text-slate-950">Rénovation salle de bains · Mme Garnier</p>
          </div>
          <span className="badge bg-emerald-50 text-emerald-800 ring-emerald-200">
            <CircleCheck className="size-3.5" /> Signé
          </span>
        </div>

        <ul className="divide-y divide-slate-100 px-5 text-sm">
          {items.map((l, i) => (
            <li key={l.label} className="flex items-baseline justify-between gap-4 py-2.5">
              <span className="min-w-0">
                <span className="block truncate text-slate-800">{l.label}</span>
                <span className="text-xs text-slate-500 tabular-nums">
                  {l.quantityMilli / 1000} × {eur(l.unitPriceCents)} · TVA {pct(l.vatRateBp)}
                </span>
              </span>
              <span className="num font-medium text-slate-900">{eur(totals.lineTotalsHtCents[i]!)}</span>
            </li>
          ))}
        </ul>

        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 border-t border-slate-200 bg-slate-50 px-5 py-4 text-sm tabular-nums">
          <dt className="text-slate-600">Total HT</dt><dd className="num">{eur(totals.totalHtCents)}</dd>
          {totals.vatBreakdown.map((v) => (
            <div key={v.vatRateBp} className="contents">
              <dt className="text-slate-600">TVA {pct(v.vatRateBp)}</dt><dd className="num">{eur(v.vatCents)}</dd>
            </div>
          ))}
          <dt className="mt-1 font-semibold text-slate-950">Total TTC</dt><dd className="num mt-1 text-base font-bold text-slate-950">{eur(totals.totalTtcCents)}</dd>
        </dl>

        <div className="flex items-center gap-3 border-t border-slate-200 px-5 py-3">
          <span className="grid size-8 place-items-center rounded-lg bg-brand-50 text-brand-600"><CreditCard className="size-4" /></span>
          <p className="text-sm">
            <span className="font-semibold text-slate-950">Acompte 30 % payé via Stripe</span>
            <span className="block text-slate-600 tabular-nums">{eur(totals.depositCents)} reçus le 4 décembre</span>
          </p>
        </div>
      </div>

      {/* Photo de chantier en CSS, calée sous le coin vide du bandeau acompte pour ne masquer aucun montant. */}
      <figure className="card mt-4 p-2 sm:w-52 shadow-lg shadow-slate-900/10 sm:absolute sm:-right-4 sm:-bottom-28 sm:mt-0 xl:-right-8">
        <div
          className={`relative grid h-44 place-items-center sm:h-28 overflow-hidden rounded-lg transition-colors ${after ? "bg-sky-50 bg-[linear-gradient(#e2e8f0_1px,transparent_1px),linear-gradient(90deg,#e2e8f0_1px,transparent_1px)] bg-size-[14px_14px]" : "bg-stone-300 bg-[repeating-linear-gradient(135deg,#a8a29e_0_6px,#d6d3d1_6px_12px)]"}`}
        >
          <Bath className={`size-14 sm:size-10 ${after ? "text-brand-600" : "text-stone-600"}`} strokeWidth={1.5} />
          <span className="badge absolute top-1.5 left-1.5 bg-white/90 text-amber-700 ring-amber-200">
            <Camera className="size-3" /> Chantier
          </span>
        </div>
        <figcaption className="mt-2 flex rounded-md bg-slate-100 p-0.5 text-xs font-semibold">
          {(["Avant", "Après"] as const).map((label, i) => (
            <button
              key={label}
              type="button"
              aria-pressed={after === (i === 1)}
              onClick={() => setAfter(i === 1)}
              className="flex-1 rounded px-2 py-1 text-slate-600 aria-pressed:bg-white aria-pressed:text-slate-950 aria-pressed:shadow-xs"
            >
              {label}
            </button>
          ))}
        </figcaption>
      </figure>
    </div>
  );
}
