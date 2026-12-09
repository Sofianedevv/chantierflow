"use client";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";

/** GET au montage ; `reload()` relance, `setData()` remplace par une réponse de mutation. */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string>();
  const reload = useCallback(() => {
    if (!path) return;
    api<T>(path).then(setData, (e: Error) => setError(e.message));
  }, [path]);
  useEffect(reload, [reload]);
  return { data, error, setData, reload };
}
