import type { Metadata } from "next";
import { VerificarEmail } from "@/components/auth/verificar-email";

export const metadata: Metadata = {
  title: "Confirmar e-mail · Caderneta",
  referrer: "no-referrer",
};

export default async function VerificarEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  return <VerificarEmail token={typeof token === "string" ? token : ""} />;
}
