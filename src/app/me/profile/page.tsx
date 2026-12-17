import { i18n } from "@/lib/server/lang";
import { ProfileEditor } from "@/components/ProfileEditor";

export async function generateMetadata() {
  const { t } = await i18n();
  return { title: t("Edit profile") };
}

export default function EditProfile() {
  return <ProfileEditor />;
}
