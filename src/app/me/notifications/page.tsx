import { i18n } from "@/lib/server/lang";
import { NotificationsPage } from "@/components/Notifications";

export async function generateMetadata() {
  const { t } = await i18n();
  return { title: t("Notifications") };
}

export default function Notifications() {
  return <NotificationsPage />;
}
