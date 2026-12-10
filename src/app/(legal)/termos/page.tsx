import type { Metadata } from "next";
import Link from "next/link";
import { CONTATO } from "@/lib/contato";
import { VERSOES_DOCUMENTOS } from "@/lib/documentos";
import { fmtData } from "../versao";

export const metadata: Metadata = { title: "Termos de Uso · Caderneta" };

// Antes de abrir para o público: revisar com um advogado (foro, planos pagos,
// identificação do fornecedor pelo Código de Defesa do Consumidor).
export default function Termos() {
  return (
    <>
      <h1>Termos de Uso</h1>
      <p className="text-neutral-700">
        Versão de {fmtData(VERSOES_DOCUMENTOS.termos)}
      </p>

      <h2>1. O que é a Caderneta</h2>
      <p>
        Um app para organizar suas finanças pessoais: você importa extratos e
        faturas ou lança gastos à mão, e o app categoriza, resume e alerta. A
        Caderneta <strong>não é um banco</strong>, não movimenta dinheiro e não
        dá recomendação de investimento.
      </p>

      <h2>2. Sua conta</h2>
      <ul>
        <li>
          Você precisa ter 18 anos ou mais, ou autorização dos responsáveis.
        </li>
        <li>
          Use um e-mail seu e uma senha que não use em outros lugares. Você é
          responsável pelo que for feito com a sua conta.
        </li>
        <li>
          Os dados que você cadastra são seus. Você pode exportá-los ou excluir
          a conta quando quiser, em Configurações › Conta.
        </li>
      </ul>

      <h2>3. Uso aceitável</h2>
      <p>
        Não use o app para atividades ilegais, não tente acessar dados de outras
        pessoas, não sobrecarregue o serviço de propósito e não tente contornar
        os limites de uso. Podemos suspender contas que façam isso.
      </p>

      <h2>4. Informações e IA</h2>
      <p>
        Categorias sugeridas, resumos e alertas são gerados automaticamente e
        podem conter erros. Confira antes de tomar decisões financeiras. O
        tratamento dos seus dados segue a{" "}
        <Link href="/privacidade">Política de Privacidade</Link>.
      </p>

      <h2>5. Planos</h2>
      <p>
        Hoje a Caderneta é gratuita. Se planos pagos forem criados, preço,
        limites e forma de cancelamento serão mostrados antes de qualquer
        cobrança, e nada será cobrado sem a sua contratação expressa.
      </p>

      <h2>6. Disponibilidade</h2>
      <p>
        Fazemos o possível para manter o app no ar e seus dados seguros, mas o
        serviço é oferecido como está e pode ficar fora do ar por manutenção ou
        falhas. Mantenha uma cópia exportada do que for importante para você.
      </p>

      <h2>7. Mudanças</h2>
      <p>
        Podemos atualizar estes termos. Quando a mudança for relevante, o app
        pede que você leia e aceite a nova versão antes de continuar.
      </p>

      <h2>8. Contato</h2>
      <p>
        Dúvidas: <a href={`mailto:${CONTATO.email}`}>{CONTATO.email}</a>. Estes
        termos seguem as leis brasileiras, incluindo o Código de Defesa do
        Consumidor.
      </p>
    </>
  );
}
