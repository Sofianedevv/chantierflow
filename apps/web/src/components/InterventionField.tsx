"use client";
import { use, useState } from "react";
import { interventionStatusOf, interventionStatusSchema, MAX_PHOTO_BYTES, type InterventionStatus } from "@chantierflow/shared";
import { PhotoGallery } from "@/components/PhotoGallery";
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

  if (error) return <p role="alert" className="text-red-700">{error}</p>;
  if (!it) return <p className="text-stone-500">Chargement…</p>;
  const current = interventionStatusOf(it);

  return (
    <div className="flex flex-col gap-6">
      <section>
        <h1 className="text-xl font-semibold leading-snug">{it.quote?.title ?? "Intervention"}</h1>
        <p className="text-stone-600">{it.client.name}</p>
        {it.client.address && (
          <a className="text-amber-800 underline" href={`https://maps.google.com/?q=${encodeURIComponent(it.client.address)}`}>{it.client.address}</a>
        )}
        {it.client.phone && <a className="btn mt-3 w-full" href={`tel:${it.client.phone.replace(/\s/g, "")}`}>Appeler {it.client.phone}</a>}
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

      {message && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{message}</p>}

      {(["BEFORE", "AFTER"] as const).map((type) => (
        <section key={type} className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Photos {type === "BEFORE" ? "avant" : "après"}</h2>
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
    </div>
  );
}
