"use client";
import Link from "next/link";
import { ArrowLeft, Camera, FileDown, MapPin, Navigation, Phone } from "lucide-react";
import { use, useState } from "react";
import { interventionStatusOf, interventionStatusSchema, MAX_PHOTO_BYTES, type InterventionStatus } from "@chantierflow/shared";
import { BeforeAfter } from "@/components/PhotoGallery";
import { ReceptionForm } from "@/components/ReceptionForm";
import { ErrorNote, Loading, StatusBadge } from "@/components/States";
import { useApi } from "@/hooks/useApi";
import { useToast } from "@/hooks/useToast";
import { api, eur } from "@/lib/api";
import { compressImage } from "@/lib/compressImage";
import { interventionStatusLabels, interventionStatusTones } from "@/lib/labels";
import type { Intervention } from "@/lib/types";

type Upload = { key: string; url: string; headers: Record<string, string> };
const noteTime = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" });

export function InterventionField({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: it, error, setData } = useApi<Intervention>(`/interventions/${id}`);
  const [busy, setBusy] = useState<string>();
  const [note, setNote] = useState("");
  const { toast, notify } = useToast();

  const run = (label: string, done: string, action: () => Promise<Intervention>) => {
    setBusy(label);
    return action()
      .then(
        (updated) => { setData(updated); notify({ text: done }); return true; },
        (e: Error) => { notify({ text: e.message, error: true }); return false; },
      )
      .finally(() => setBusy(undefined));
  };

  const setStatus = (status: InterventionStatus) =>
    run(status, `Statut : ${interventionStatusLabels[status]}`, () => api<Intervention>(`/interventions/${id}/status`, { method: "PATCH", json: { status } }));

  const addNote = async () => {
    if (await run("note", "Note ajoutée", () => api<Intervention>(`/interventions/${id}/notes`, { json: { text: note } }))) setNote("");
  };

  const addPhoto = (type: "BEFORE" | "AFTER", file: File) =>
    run(type + "-photo", "Photo envoyée", async () => {
      const blob = await compressImage(file);
      if (blob.size > MAX_PHOTO_BYTES) throw new Error("Photo trop lourde, même compressée");
      const upload = await api<Upload>(`/interventions/${id}/photos/upload-url`, { json: { contentType: "image/jpeg", size: blob.size } });
      const put = await fetch(upload.url, { method: "PUT", headers: upload.headers, body: blob });
      if (!put.ok) throw new Error(`Envoi de la photo refusé (${put.status})`);
      return api<Intervention>(`/interventions/${id}/photos`, { json: { key: upload.key, type } });
    });

  const deletePhoto = (photoId: string) => {
    if (window.confirm("Supprimer définitivement cette photo ?")) void run("delete-photo", "Photo supprimée", () => api<Intervention>(`/interventions/${id}/photos/${photoId}`, { method: "DELETE" }));
  };

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!it) return <Loading />;
  const current = interventionStatusOf(it);

  return (
    // --dock : barre basse (mobile) + barre de statut, pour que les toasts restent au-dessus.
    <div className="flex flex-col gap-8 pb-20 [--dock:calc(9rem+env(safe-area-inset-bottom))] md:[--dock:5rem]">
      <section className="flex flex-col gap-1">
        <Link href="/terrain" className="-ml-2 inline-flex min-h-11 items-center gap-1.5 self-start px-2 text-sm font-medium text-slate-600"><ArrowLeft className="size-4" /> Mes chantiers</Link>
        <p><StatusBadge tone={interventionStatusTones[current]}>{interventionStatusLabels[current]}</StatusBadge></p>
        <h1 className="mt-2 text-2xl font-bold leading-tight">{it.quote?.title ?? "Intervention"}</h1>
        <p className="font-medium text-slate-700">{it.client.name}</p>
        {it.client.address && <p className="flex items-start gap-1.5 text-slate-600"><MapPin className="mt-0.5 size-4 shrink-0" />{it.client.address}</p>}
        {(it.client.address || it.client.phone) && (
          <div className="mt-3 grid auto-cols-fr grid-flow-col gap-2">
            {it.client.address && (
              <a className="btn min-h-12" href={`https://maps.google.com/?q=${encodeURIComponent(it.client.address)}`} target="_blank" rel="noreferrer"><Navigation className="size-5" /> Itinéraire</a>
            )}
            {it.client.phone && <a className="btn min-h-12" href={`tel:${it.client.phone.replace(/\s/g, "")}`}><Phone className="size-5" /> Appeler</a>}
          </div>
        )}
        {/* Présent uniquement pour un OWNER : l'API ne renvoie aucun montant à un COLLABORATOR. */}
        {it.quote?.totalTtcCents !== undefined && (
          <p className="mt-3 text-sm text-slate-700 tabular-nums">
            Devis {eur(it.quote.totalTtcCents)} TTC · acompte {eur(it.quote.depositCents ?? 0)} {it.quote.depositPaidAt ? "(payé)" : "(en attente)"}
          </p>
        )}
      </section>

      <BeforeAfter
        photos={it.photos ?? []}
        onDelete={busy ? undefined : deletePhoto}
        action={(type) => (
          <label className={`btn btn-accent min-h-14 text-base ${busy ? "pointer-events-none opacity-50" : ""}`} aria-busy={busy === type + "-photo"}>
            {busy !== type + "-photo" && <Camera className="size-5" />}
            {busy === type + "-photo" ? "Envoi…" : `Photo ${type === "BEFORE" ? "avant" : "après"}`}
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void addPhoto(type, file);
              }}
            />
          </label>
        )}
      />

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-bold">Journal de chantier</h2>
        <label className="sr-only" htmlFor="note">Nouvelle note</label>
        <textarea id="note" rows={3} className="input py-2 text-base" placeholder="Fuite repérée sous l'évier…" value={note} onChange={(e) => setNote(e.target.value)} />
        <button className="btn btn-primary min-h-14 text-base" aria-busy={busy === "note"} disabled={!note.trim() || !!busy} onClick={addNote}>
          Ajouter la note
        </button>
        {it.notes.length > 0 && (
          <ol className="flex flex-col gap-2">
            {it.notes.map((n) => (
              <li key={n.id} className="card flex flex-col gap-1">
                <p className="text-sm text-slate-600">
                  <time dateTime={n.createdAt}>{noteTime.format(new Date(n.createdAt))}</time> · {n.author?.name ?? "Ancien membre"}
                </p>
                <p className="whitespace-pre-line">{n.content}</p>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-bold">Procès-verbal de réception</h2>
        {it.reception ? (
          <div className="card flex flex-col gap-2">
            <p>
              Signé le {noteTime.format(new Date(it.reception.signedAt))} par {it.reception.clientSignerName} (client) et {it.reception.artisanName}.
            </p>
            <p className="whitespace-pre-line text-slate-700">{it.reception.reserves ? `Réserves : ${it.reception.reserves}` : "Réception sans réserve."}</p>
            <a className="btn min-h-12" href={`/api/interventions/${id}/reception/pdf`} download><FileDown className="size-5" /> Télécharger le PV (PDF)</a>
          </div>
        ) : (
          <ReceptionForm disabled={!!busy} onSign={(body) => run("reception", "Procès-verbal signé", () => api<Intervention>(`/interventions/${id}/reception`, { json: body }))} />
        )}
      </section>

      {/* Statut fixé juste au-dessus de la barre basse : un seul geste du pouce, où que l'on soit dans la page. */}
      <section aria-label="Statut de l'intervention" className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-10 border-t border-slate-200 bg-white/95 backdrop-blur md:bottom-0 md:left-60">
        <div className="mx-auto grid max-w-xl grid-cols-3 gap-2 px-4 py-2">
          {interventionStatusSchema.options.map((s) => (
            <button
              key={s}
              type="button"
              className={`btn min-h-12 text-base ${s === current ? "btn-primary" : ""}`}
              aria-pressed={s === current}
              aria-busy={busy === s}
              disabled={!!busy || !!it.reception}
              onClick={() => setStatus(s)}
            >
              {interventionStatusLabels[s]}
            </button>
          ))}
        </div>
      </section>
      {toast}
    </div>
  );
}
