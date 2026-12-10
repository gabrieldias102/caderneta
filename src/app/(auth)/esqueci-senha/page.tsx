import type { Metadata } from "next";
import { EsqueciForm } from "@/components/auth/esqueci-form";

export const metadata: Metadata = { title: "Esqueci minha senha · Caderneta" };

export default function EsqueciSenha() {
  return <EsqueciForm />;
}
