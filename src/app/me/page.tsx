import { i18n } from "@/lib/server/lang";
import { MyAccount } from "@/components/MyAccount";

export async function generateMetadata() {
  const { t } = await i18n();
  return { title: t("Your account") };
}

export default function Me() {
  return <MyAccount />;
}
