/** Appel à l'API via le proxy /api ; lève une Error portant le message renvoyé par AllExceptionsFilter. */
export async function api<T = unknown>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  const res = await fetch(`/api${path}`, {
    ...rest,
    ...(json !== undefined && { method: rest.method ?? "POST", body: JSON.stringify(json), headers: { "Content-Type": "application/json" } }),
  });
  // Session expirée : rechargement complet vers la connexion (hors composant, pas de router ici).
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  if (res.status === 401 && !path.startsWith("/auth/")) window.location.href = "/login";
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { message?: string | string[] } | null;
    // Messages par défaut de Nest (en anglais) remplacés ; les messages métier en français sont gardés.
    const message = res.status >= 500 ? "Erreur inattendue, réessayez dans un instant" : body?.message === "Not Found" ? "Élément introuvable ou supprimé" : body?.message;
    throw Object.assign(new Error([message ?? `Erreur ${res.status}`].flat().join(", ")), { status: res.status });
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

const euro = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
export const eur = (cents: number) => euro.format(cents / 100);
// Espace insécable : « 30 % » ne se coupe jamais en fin de ligne.
export const pct = (bp: number) => `${bp / 100}\u00a0%`;
export const date = (d: string | null | undefined) => (d ? new Date(d).toLocaleDateString("fr-FR") : "—");
