import Link from "next/link";
import { Logo } from "@/components/layout/logo";

export default function LegalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <main className="mx-auto grid w-[min(720px,100%)] gap-6 px-4 py-8 lg:py-12">
      <Link href="/" className="no-underline" aria-label="Ir para a Caderneta">
        <Logo className="text-[26px]" />
      </Link>
      <article className="grid gap-4 text-md leading-relaxed [&_h1]:text-3xl [&_h1]:leading-tight [&_h2]:mt-4 [&_h2]:text-xl [&_li]:ml-5 [&_li]:list-disc [&_ul]:grid [&_ul]:gap-1.5">
        {children}
      </article>
    </main>
  );
}
