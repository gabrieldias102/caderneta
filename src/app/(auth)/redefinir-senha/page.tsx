import type { Metadata } from "next";
import { RedefinirForm } from "@/components/auth/redefinir-form";

export const metadata: Metadata = {
  title: "Nova senha · Caderneta",
  referrer: "no-referrer",
};

export default async function RedefinirSenha({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  return <RedefinirForm token={typeof token === "string" ? token : ""} />;
}
