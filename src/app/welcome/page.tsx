import type { Metadata } from "next";
import { Welcome } from "@/components/Welcome";

export const metadata: Metadata = { title: "Welcome", description: "Connect a wallet, verify you're a builder, and set up your Lonca profile." };

export default function WelcomePage() {
  return <Welcome />;
}
