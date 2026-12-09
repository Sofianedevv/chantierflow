"use client";
import { notFound } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";

/** GET au montage ; `reload()` relance, `setData()` remplace par une réponse de mutation. Un 404 affiche le not-found.tsx le plus proche. */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string>();
  const [missing, setMissing] = useState(false);
  const reload = useCallback(() => {
    if (!path) return;
    api<T>(path).then(setData, (e: Error & { status?: number }) => (e.status === 404 ? setMissing(true) : setError(e.message)));
  }, [path]);
  useEffect(reload, [reload]);
  // notFound() doit être levé pendant le rendu, pas dans la promesse.
  if (missing) notFound();
  return { data, error, setData, reload };
}
