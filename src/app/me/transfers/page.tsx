import { i18n } from "@/lib/server/lang";
import { Transfers } from "@/components/Transfers";

export async function generateMetadata() {
  const { t } = await i18n();
  return { title: t("Transfers") };
}

export default function TransfersPage() {
  return <Transfers />;
}
