import { Nav } from "@/components/Nav";
import { MyAccount } from "@/components/MyAccount";

export const metadata = { title: "Your account" };

export default function Me() {
  return (
    <>
      <Nav />
      <main className="page me">
        <MyAccount />
      </main>
    </>
  );
}
