import { i18n } from "@/lib/server/lang";
import { SponsorDashboard } from "@/components/SponsorDashboard";

export async function generateMetadata() {
  const { t } = await i18n();
  return { title: t("Sponsor dashboard") };
}

export default function Sponsor() {
  return <SponsorDashboard />;
}
