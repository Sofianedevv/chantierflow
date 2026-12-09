"use client";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";

export function LogoutButton() {
  const router = useRouter();
  return (
    <button className="-mr-2 min-h-11 px-2 text-sm text-stone-600 transition-colors hover:text-stone-900" onClick={() => api("/auth/logout", { method: "POST" }).finally(() => router.push("/"))}>
      Déconnexion
    </button>
  );
}
