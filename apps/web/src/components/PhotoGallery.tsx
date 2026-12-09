import type { Photo } from "@/lib/types";

/** URLs signées temporaires (1 h) : <img> simple, next/image n'a rien à optimiser ni à mettre en cache ici. */
export function PhotoGallery({ photos }: { photos: Pick<Photo, "id" | "url" | "caption">[] }) {
  if (!photos.length) return <p className="rounded-lg border border-dashed border-stone-300 p-4 text-center text-sm text-stone-500">Aucune photo</p>;
  return (
    <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {photos.map((p) => (
        <li key={p.id}>
          <a href={p.url} target="_blank" rel="noreferrer">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.url} alt={p.caption ?? "Photo de chantier"} loading="lazy" className="aspect-square w-full rounded-lg bg-stone-200 object-cover" />
          </a>
          {p.caption && <p className="mt-1 text-xs text-stone-600">{p.caption}</p>}
        </li>
      ))}
    </ul>
  );
}
