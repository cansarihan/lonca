import { Nav } from "@/components/Nav";
import { PostForm } from "@/components/PostForm";
import { i18n } from "@/lib/server/lang";

export async function generateMetadata() {
  const { t } = await i18n();
  return { title: t("Post a bounty") };
}

export default async function NewBounty() {
  const { t } = await i18n();
  return (
    <>
      <Nav />
      <main className="page post">
        <header className="post-head">
          <h1>{t("Post a bounty")}</h1>
          <p className="lede">
            {t("Describe the task and set the prize. When you publish, the prize moves into its own escrow in the same transaction, and the bounty goes live with a link anyone can check.")}
          </p>
        </header>
        <PostForm />
      </main>
    </>
  );
}
