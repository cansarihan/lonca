import { Nav } from "@/components/Nav";
import { PostForm } from "@/components/PostForm";

export const metadata = { title: "Post a bounty" };

export default function NewBounty() {
  return (
    <>
      <Nav />
      <main className="page post">
        <header className="post-head">
          <h1>Post a bounty</h1>
          <p className="lede">
            Describe the task and set the prize. When you publish, the prize moves into its own escrow in the same
            transaction, and the bounty goes live with a link anyone can check.
          </p>
        </header>
        <PostForm />
      </main>
    </>
  );
}
