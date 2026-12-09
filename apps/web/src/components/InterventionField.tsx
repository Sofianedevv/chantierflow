"use client";
import Link from "next/link";
import { use, useState } from "react";
import { interventionStatusOf, interventionStatusSchema, MAX_PHOTO_BYTES, type InterventionStatus } from "@chantierflow/shared";
import { PhotoGallery } from "@/components/PhotoGallery";
import { ErrorNote, Loading } from "@/components/States";
import { useApi } from "@/hooks/useApi";
import { api, eur } from "@/lib/api";
import { compressImage } from "@/lib/compressImage";
import { interventionStatusLabels } from "@/lib/labels";
import type { Intervention } from "@/lib/types";

type Upload = { key: string; url: string; headers: Record<string, string> };

export function InterventionField({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: it, error, setData } = useApi<Intervention>(`/interventions/${id}`);
  const [busy, setBusy] = useState<string>();
  const [message, setMessage] = useState<string>();
  const [note, setNote] = useState("");

  const run = (label: string, action: () => Promise<Intervention>) => {
    setBusy(label);
    setMessage(undefined);
    return action()
      .then((updated) => { setData(updated); return true; }, (e: Error) => { setMessage(e.message); return false; })
      .finally(() => setBusy(undefined));
  };

  const setStatus = (status: InterventionStatus) =>
    run(status, () => api<Intervention>(`/interventions/${id}/status`, { method: "PATCH", json: { status } }));

  const addNote = async () => {
    if (await run("note", () => api<Intervention>(`/interventions/${id}/notes`, { json: { text: note } }))) setNote("");
  };

  const addPhoto = (type: "BEFORE" | "AFTER", file: File) =>
    run(type + "-photo", async () => {
      const blob = await compressImage(file);
      if (blob.size > MAX_PHOTO_BYTES) throw new Error("Photo trop lourde, même compressée");
      const upload = await api<Upload>(`/interventions/${id}/photos/upload-url`, { json: { contentType: "image/jpeg", size: blob.size } });
      const put = await fetch(upload.url, { method: "PUT", headers: upload.headers, body: blob });
      if (!put.ok) throw new Error(`Envoi de la photo refusé (${put.status})`);
      return api<Intervention>(`/interventions/${id}/photos`, { json: { key: upload.key, type } });
    });

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!it) return <Loading />;
  const current = interventionStatusOf(it);

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-1">
        <Link href="/terrain" className="-ml-2 inline-flex min-h-11 items-center self-start px-2 text-sm text-stone-500">← Mes chantiers</Link>
        <h1 className="text-2xl font-semibold leading-tight">{it.quote?.title ?? "Intervention"}</h1>
        <p className="text-stone-600">{it.client.name}</p>
        {it.client.address && <p className="text-stone-600">{it.client.address}</p>}
        {(it.client.address || it.client.phone) && (
          <div className="mt-3 grid auto-cols-fr grid-flow-col gap-2">
            {it.client.address && (
              <a className="btn" href={`https://maps.google.com/?q=${encodeURIComponent(it.client.address)}`} target="_blank" rel="noreferrer">Itinéraire</a>
            )}
            {it.client.phone && <a className="btn" href={`tel:${it.client.phone.replace(/\s/g, "")}`}>Appeler</a>}
          </div>
        )}
        {/* Présent uniquement pour un OWNER : l'API ne renvoie aucun montant à un COLLABORATOR. */}
        {it.quote?.totalTtcCents !== undefined && (
          <p className="mt-3 text-sm text-stone-600">
            Devis {eur(it.quote.totalTtcCents)} TTC · acompte {eur(it.quote.depositCents ?? 0)} {it.quote.depositPaidAt ? "(payé)" : "(en attente)"}
          </p>
        )}
      </section>

      <section aria-label="Statut" className="grid grid-cols-3 gap-2">
        {interventionStatusSchema.options.map((s) => (
          <button
            key={s}
            className={`btn min-h-16 flex-col gap-0 text-base ${s === current ? "btn-primary" : ""}`}
            aria-pressed={s === current}
            disabled={!!busy}
            onClick={() => setStatus(s)}
          >
            {interventionStatusLabels[s]}
          </button>
        ))}
      </section>


      {(["BEFORE", "AFTER"] as const).map((type) => (
        <section key={type} className="flex flex-col gap-3">
          <h2 className="flex items-baseline justify-between text-lg font-semibold">
            Photos {type === "BEFORE" ? "avant" : "après"}
            <span className="text-sm font-normal text-stone-500 tabular-nums">{it.photos?.filter((p) => p.type === type).length ?? 0}</span>
          </h2>
          <PhotoGallery photos={it.photos?.filter((p) => p.type === type) ?? []} />
          <label className={`btn btn-accent min-h-14 text-base ${busy ? "pointer-events-none opacity-50" : ""}`}>
            {busy === type + "-photo" ? "Envoi…" : `Prendre une photo ${type === "BEFORE" ? "avant" : "après"}`}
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
        </section>
      ))}

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Notes terrain</h2>
        {it.notes && <p className="card whitespace-pre-line">{it.notes}</p>}
        <label className="sr-only" htmlFor="note">Nouvelle note</label>
        <textarea id="note" rows={3} className="input py-2 text-base" placeholder="Fuite repérée sous l'évier…" value={note} onChange={(e) => setNote(e.target.value)} />
        <button className="btn btn-primary min-h-14 text-base" disabled={!note.trim() || !!busy} onClick={addNote}>
          Ajouter la note
        </button>
      </section>

      {/* En bas d'écran : visible quel que soit le bouton touché, même loin en haut de page. */}
      {message && (
        <div className="fixed inset-x-4 bottom-4 z-10 mx-auto max-w-xl shadow-sm">
          <ErrorNote>{message}</ErrorNote>
        </div>
      )}
    </div>
  );
}
