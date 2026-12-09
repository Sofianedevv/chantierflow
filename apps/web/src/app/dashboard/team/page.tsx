import type { Metadata } from "next";
import { TeamPanel } from "@/components/TeamPanel";

export const metadata: Metadata = { title: "Équipe" };

export default function TeamPage() {
  return <TeamPanel />;
}
