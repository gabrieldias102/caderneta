import type { Metadata } from "next";
import { CONTATO } from "@/lib/contato";
import { VERSOES_DOCUMENTOS } from "@/lib/documentos";
import { fmtData } from "../versao";

export const metadata: Metadata = {
  title: "Política de Privacidade · Caderneta",
};

// Antes de abrir para o público: revisar com um advogado e preencher o
// controlador (nome ou razão social e CPF/CNPJ) na seção 1.
export default function Privacidade() {
  return (
    <>
      <h1>Política de Privacidade</h1>
      <p className="text-neutral-700">
        Versão de {fmtData(VERSOES_DOCUMENTOS.privacidade)}
      </p>
      <p>
        A Caderneta é um app de controle financeiro pessoal. Esta política
        explica quais dados guardamos, para quê, com quem eles são
        compartilhados e como você exerce seus direitos pela Lei Geral de
        Proteção de Dados (LGPD, Lei 13.709/2018).
      </p>

      <h2>1. Quem é o responsável</h2>
      <p>
        O controlador dos dados é a pessoa que mantém a Caderneta. Para qualquer
        assunto de privacidade, inclusive falar com o encarregado (DPO), escreva
        para <a href={`mailto:${CONTATO.email}`}>{CONTATO.email}</a>.
      </p>

      <h2>2. Quais dados guardamos</h2>
      <ul>
        <li>
          <strong>Conta:</strong> nome, e-mail, a senha em forma de hash (nunca
          a senha em si) e a data em que você confirmou o e-mail.
        </li>
        <li>
          <strong>Dados financeiros que você cadastra ou importa:</strong>{" "}
          lançamentos (data, descrição, estabelecimento, valor, categoria),
          contas e cartões, regras de categoria, orçamentos, metas de economia
          (nome, valor, prazo e aportes) e o histórico de importações (nome do
          arquivo e quantidade de lançamentos).
        </li>
        <li>
          <strong>Bancos conectados (Open Finance), se você conectar:</strong>{" "}
          saldos, faturas, limites, lançamentos dos últimos 12 meses e
          investimentos, trazidos com a sua autorização no sistema do Banco
          Central. Nunca recebemos nem guardamos a senha do seu banco.
        </li>
        <li>
          <strong>Conversas com o assistente, se você ativá-lo:</strong> suas
          perguntas e as respostas, até você apagá-las.
        </li>
        <li>
          <strong>Preferências:</strong> tema, alertas e outras configurações.
        </li>
        <li>
          <strong>Segurança:</strong> sessões de acesso (guardamos só um resumo
          criptográfico do código da sessão) e contagem de tentativas de login,
          para bloquear abusos.
        </li>
        <li>
          <strong>Aceites:</strong> qual versão destes documentos você aceitou e
          quando.
        </li>
      </ul>
      <p>
        <strong>
          Os arquivos que você importa (extratos e faturas) não saem do seu
          aparelho.
        </strong>{" "}
        Eles são lidos no navegador e só os lançamentos que você revisou e
        confirmou são enviados ao servidor. A exceção é a IA na importação,
        quando você a liga (seção 4): aí um PDF que o navegador não consiga ler
        vai para a IA ler, e não é guardado.
      </p>

      <h2>3. Para que usamos</h2>
      <ul>
        <li>
          Mostrar suas finanças, sincronizar entre seus aparelhos e gerar
          relatórios e alertas (execução do contrato, art. 7º, V).
        </li>
        <li>
          Proteger a conta e o serviço contra fraudes e abusos (legítimo
          interesse, art. 7º, IX).
        </li>
        <li>
          Enviar e-mails da conta: confirmação de e-mail e redefinição de senha.
        </li>
      </ul>
      <p>
        <strong>
          Não vendemos seus dados, não mostramos anúncios e não usamos
          rastreadores de terceiros.
        </strong>{" "}
        O app usa um único cookie, necessário para manter você conectado.
      </p>

      <h2>4. Inteligência artificial</h2>
      <p>Usamos o modelo Claude, da Anthropic, em quatro recursos:</p>
      <ul>
        <li>
          <strong>Resumo do mês:</strong> envia só{" "}
          <strong>totais agregados</strong> (receitas, despesas e valores por
          categoria do mês atual e do anterior). Lançamentos individuais,
          descrições e estabelecimentos não são enviados.
        </li>
        <li>
          <strong>Resumo semanal</strong> (agente que você liga em Agentes):
          como o resumo do mês, envia só totais agregados da semana e das
          semanas anteriores.
        </li>
        <li>
          <strong>Assistente:</strong> só funciona depois que você o autoriza, e
          você pode desativá-lo a qualquer momento. Para responder, ele envia à
          Anthropic a sua pergunta e as partes dos seus dados necessárias para a
          resposta: datas, descrições, valores e categorias de lançamentos,
          nomes e saldos de contas e cartões, orçamentos, metas e investimentos
          (base legal: consentimento, art. 7º, I).
        </li>
        <li>
          <strong>IA na importação:</strong> só funciona depois que você a liga
          na tela de importação, e você pode desligá-la a qualquer momento. Com
          ela, a descrição e o valor dos lançamentos que as suas regras e o seu
          histórico não categorizaram vão para a Anthropic sugerir a categoria;
          e um PDF de extrato ou fatura que o navegador não consiga ler vai
          inteiro para ela extrair os lançamentos. Nem o PDF nem as descrições
          ficam guardados por nós além do que você confirmar na revisão (base
          legal: consentimento, art. 7º, I).
        </li>
      </ul>
      <p>
        A Anthropic trata esses dados em nosso nome, apenas para gerar as
        respostas, e não os usa para treinar seus modelos.
      </p>

      <h2>5. Com quem compartilhamos</h2>
      <p>
        Só com os fornecedores necessários para o app funcionar, que tratam os
        dados em nosso nome:
      </p>
      <ul>
        <li>Vercel: hospedagem do app.</li>
        <li>Neon: banco de dados (Postgres).</li>
        <li>
          Anthropic: resumo do mês e assistente, como descrito na seção 4.
        </li>
        <li>
          Pluggy: conexão com bancos pelo Open Finance, só se você conectar um
          banco.
        </li>
        <li>
          Resend: envio dos e-mails da conta e dos avisos dos agentes que você
          pedir por e-mail.
        </li>
      </ul>
      <p>
        Alguns desses fornecedores podem processar dados fora do Brasil, com as
        garantias previstas no art. 33 da LGPD. Também podemos compartilhar
        dados quando a lei ou uma ordem judicial exigir.
      </p>

      <h2>6. Por quanto tempo</h2>
      <p>
        Guardamos seus dados enquanto a conta existir. Ao excluir a conta, tudo
        é apagado na hora do banco principal; cópias de segurança são
        sobrescritas no ciclo normal do provedor, em até 30 dias.
      </p>

      <h2>7. Seus direitos</h2>
      <p>
        Você pode, a qualquer momento: confirmar e acessar seus dados,
        corrigi-los, levá-los para outro serviço, pedir a exclusão e revogar
        consentimentos. No app, em <strong>Configurações › Conta</strong>, você
        exporta tudo em JSON e exclui a conta sozinho. Para o resto, escreva
        para <a href={`mailto:${CONTATO.email}`}>{CONTATO.email}</a>. Você
        também pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD).
      </p>

      <h2>8. Segurança</h2>
      <p>
        Conexões sempre por HTTPS, senhas com hash forte (scrypt), sessões que
        expiram, limite de tentativas de login e dados separados por usuário em
        todas as consultas. Nenhum sistema é infalível: se houver um incidente
        que possa causar risco a você, avisaremos você e a ANPD.
      </p>

      <h2>9. Mudanças nesta política</h2>
      <p>
        Quando mudarmos algo relevante, a versão acima muda e o app pede que
        você leia e aceite de novo antes de continuar.
      </p>
    </>
  );
}
