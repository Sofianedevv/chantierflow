import { Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import type { Photo } from "@/lib/types";

const titles = { BEFORE: "Avant", AFTER: "Après" } as const;

/** URLs signées temporaires (1 h) : <img> simple, next/image n'a rien à optimiser ni à mettre en cache ici. */
export function PhotoGallery({ photos, onDelete }: { photos: Pick<Photo, "id" | "url" | "caption">[]; onDelete?: (id: string) => void }) {
  if (!photos.length) return <p className="rounded-lg border border-dashed border-slate-300 bg-white p-4 text-center text-sm text-slate-600">Aucune photo</p>;
  return (
    <ul className="grid grid-cols-2 gap-2">
      {photos.map((p) => (
        <li key={p.id} className="relative">
          <a href={p.url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg ring-1 ring-slate-200 focus-visible:outline-2 focus-visible:outline-brand-600">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.url} alt={p.caption ?? "Photo de chantier"} loading="lazy" className="aspect-square w-full bg-slate-200 object-cover" />
          </a>
          {onDelete && (
            <button type="button" aria-label="Supprimer la photo" className="absolute right-1 top-1 grid size-11 place-items-center rounded-lg bg-white/90 text-red-700 shadow ring-1 ring-slate-200" onClick={() => onDelete(p.id)}>
              <Trash2 className="size-5" />
            </button>
          )}
          {p.caption && <p className="mt-1 text-xs text-slate-700">{p.caption}</p>}
        </li>
      ))}
    </ul>
  );
}

/** Avant et après côte à côte sur grand écran, l'un sous l'autre sur mobile. */
export function BeforeAfter({ photos, action, onDelete }: { photos: Pick<Photo, "id" | "url" | "caption" | "type">[]; action?: (type: Photo["type"]) => ReactNode; onDelete?: (id: string) => void }) {
  return (
    <div className="grid gap-6 sm:grid-cols-2">
      {(["BEFORE", "AFTER"] as const).map((type) => {
        const list = photos.filter((p) => p.type === type);
        return (
          <section key={type} className="flex flex-col gap-3">
            <h3 className="flex items-center gap-2 font-semibold">
              <span className={`badge ${type === "BEFORE" ? "bg-slate-100 text-slate-700 ring-slate-300" : "bg-emerald-50 text-emerald-800 ring-emerald-200"}`}>{titles[type]}</span>
              <span className="text-sm font-normal text-slate-600 tabular-nums">{list.length} photo{list.length > 1 ? "s" : ""}</span>
            </h3>
            <PhotoGallery photos={list} onDelete={onDelete} />
            {action?.(type)}
          </section>
        );
      })}
    </div>
  );
}
