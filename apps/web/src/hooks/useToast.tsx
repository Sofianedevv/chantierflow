"use client";
import { X } from "lucide-react";
import { useEffect, useState } from "react";

type Toast = { text: string; error?: boolean; sticky?: boolean };

/** Message de retour en bas d'écran ; les succès disparaissent seuls, les erreurs et messages `sticky` restent jusqu'à fermeture. */
export function useToast() {
  const [toast, notify] = useState<Toast>();
  useEffect(() => {
    if (!toast || toast.error || toast.sticky) return;
    const t = setTimeout(() => notify(undefined), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  const node = toast && (
    // --dock : hauteur d'une barre fixée en bas (vue terrain), pour ne pas la recouvrir.
    <div className="fixed inset-x-4 bottom-[calc(var(--dock,0px)+1rem)] z-30 mx-auto max-w-md">
      <div
        role={toast.error ? "alert" : "status"}
        className={`flex items-start gap-3 rounded-xl p-4 text-sm shadow-lg ring-1 ${toast.error ? "bg-red-50 text-red-900 ring-red-200" : "bg-slate-900 text-white ring-slate-900"}`}
      >
        <p className="flex-1 break-all">{toast.text}</p>
        <button type="button" aria-label="Fermer" className="-m-2 grid size-11 shrink-0 place-items-center rounded-lg opacity-70 hover:opacity-100" onClick={() => notify(undefined)}>
          <X className="size-4.5" />
        </button>
      </div>
    </div>
  );
  return { toast: node, notify };
}
