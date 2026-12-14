import type { ReactNode } from "react";
import { Nav } from "@/components/Nav";
import { MeShell } from "@/components/MeShell";

export default function MeLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <Nav />
      <main className="page me">
        <MeShell>{children}</MeShell>
      </main>
    </>
  );
}
