import type { Metadata } from "next";
import { OrganizationSettings } from "@/components/OrganizationSettingsForm";

export const metadata: Metadata = { title: "Entreprise" };

export default function SettingsPage() {
  return <OrganizationSettings />;
}
