# Caderneta

Controle financeiro pessoal (pt-BR, R$). Hoje você importa o extrato ou a fatura (PDF, OFX ou CSV), revisa as categorias sugeridas e confirma; a conexão automática com bancos via Open Finance é a próxima etapa (a importação de arquivos continua como opção). Seus dados não viram anúncio: sem rastreadores de terceiros e com exportação e exclusão da conta a um clique.

Next.js 16 (App Router) + React 19 + TypeScript, Tailwind CSS 4 com os tokens do tema "Acolhedor" (claro/escuro), ícones Lucide. Backend no próprio Next (route handlers) com Postgres + Drizzle e login por e-mail e senha.

## Rodar

Precisa de Node 20+ e Docker.

```bash
npm install
cp .env.example .env.local   # DATABASE_URL já aponta para o Postgres do docker compose
npm run db:up                # Postgres 17 na porta 5433
npm run db:migrate           # cria as tabelas
npm run dev                  # http://localhost:3000 → crie uma conta em /cadastro
npm test                     # parsers, importação e sincronização
npm run format               # Prettier (ordena também as classes do Tailwind)
npm run build
```

Ao criar a conta dá para começar com os **dados de exemplo** (setembro/2026) ou vazio. Em Configurações › Conta é possível carregar os dados de exemplo depois.

Para o **resumo por IA** (Relatórios › Gerar de novo), o **Assistente** e a **IA na importação**, defina `ANTHROPIC_API_KEY` em `.env.local`. Sem a chave, o resumo é montado localmente a partir dos mesmos números e o Assistente e a IA na importação avisam que não estão configurados.

Mudou o schema (`src/db/schema.ts`)? `npm run db:generate` cria a migração em `drizzle/` e `npm run db:migrate` aplica.

## Produção

Deploy na Vercel com Postgres gerenciado (Neon): veja **[docs/DEPLOY.md](docs/DEPLOY.md)**. Lá estão as variáveis de ambiente, como rodar as migrações no banco de produção e o checklist do que falta antes de abrir para outras pessoas.

## Backend

- **Autenticação**: e-mail e senha (hash scrypt), sessão em cookie httpOnly de 30 dias com renovação automática; no banco fica só o sha256 do token. Limite de tentativas de login por IP + e-mail (guardado no Postgres, vale para todas as instâncias) e comparação em tempo constante mesmo quando o e-mail não existe. `src/proxy.ts` só redireciona quem não tem cookie para `/entrar` — a validação real é feita em cada rota da API.
- **Dados**: todas as tabelas são particionadas por usuário (chave `(user_id, id)`); nenhuma consulta roda sem o `user_id` da sessão.
- **Sincronização nos dois sentidos**: o app continua otimista — altera o estado na tela e o store (`src/lib/store.tsx`) calcula a diferença (`src/lib/sync.ts`) e envia em lote para `POST /api/sync`, que valida com Zod e grava numa transação. Sem conexão, os lotes se acumulam e são reenviados com backoff; o indicador "Tudo salvo / Salvando… / Sem conexão" fica na barra lateral.
  - Cada transação que grava dados de um usuário pega o próximo número de `perfis.rev` (a linha fica travada até o commit, então as gravações de um usuário são serializadas) e marca as linhas com essa revisão. Exclusões viram registros em `exclusoes`.
  - O cliente guarda a última revisão que tem e chama `GET /api/sync?desde=N` depois de cada envio, ao voltar para a aba, ao reconectar e a cada 30 s com a aba à vista. O que chega é mesclado por `aplicarRemoto`; o que tem alteração local pendente fica como está (a versão local sobe em seguida e vence: última gravação ganha, por linha).
  - Quem grava no servidor por conta própria (importação automática, agentes) deve usar a mesma revisão: chame `proximaRev` dentro da transação (`src/server/dados.ts`).
  - Carregar os dados de exemplo substitui tudo e marca `reset_rev`: os outros aparelhos recebem `reset` e recarregam.
- **Arquivos importados**: continuam sendo lidos no navegador. O servidor recebe só os lançamentos já revisados — o arquivo nunca sai do aparelho, a não ser com a IA na importação ligada (abaixo).
- **IA na importação**: com uma autorização própria (`consentimentos`, documento `importacao_ia`, ligada e desligada na tela de importação), a IA sugere a categoria dos itens que as regras, o histórico e as palavras-chave não resolveram (`/api/importar/categorizar`: só descrição e valor, até 200 itens, resposta estruturada com `betaZodOutputFormat`; categorias inexistentes são descartadas) e lê PDFs que o navegador não conseguiu ler (`/api/importar/pdf`: até 4 MB, o PDF vai como documento e não é guardado; linhas com data ou valor inválidos são descartadas). As partes puras ficam em `src/lib/import/ia.ts`; a chamada à IA, em `src/server/importacao-ia.ts`. A IA nunca passa de 95% de confiança e só troca uma sugestão local se estiver mais confiante; itens com regra, editados, neutros ou Pix para pessoa física não vão para ela. Se a IA falhar, a importação segue com as sugestões locais. Cada pedido consome a cota `iaImportacaoDia` (Grátis: 10 por dia).
- **CSRF**: rotas que alteram dados exigem mesma origem (`Origin`/`Sec-Fetch-Site`) e o cookie é `SameSite=Lax`.
- **Cabeçalhos**: CSP, `X-Frame-Options`, `nosniff`, `Referrer-Policy` e `Permissions-Policy` em todas as respostas (`next.config.ts`).
- **Conta**: em Configurações › Conta é possível exportar tudo em JSON e excluir a conta (pede a senha; os dados são apagados em cascata).
- **E-mail**: confirmação de e-mail e redefinição de senha por links de uso único (no banco só o sha256; verificação vale 7 dias, redefinição 1 hora). Redefinir a senha encerra todas as sessões. Envio pela Resend (`src/server/email.ts`); sem `RESEND_API_KEY`, em desenvolvimento o link sai no terminal. Os links usam `APP_URL`, nunca o cabeçalho `Host`.
- **LGPD**: `/privacidade` e `/termos`, aceite obrigatório no cadastro e registro de cada aceite em `consentimentos` (documento + versão). Ao mudar a versão em `src/lib/documentos.ts`, o app pede o aceite de novo.
- **Open Finance** (Pluggy): "Conectar banco" em Contas abre o widget da Pluggy (`pluggy-connect-sdk`) com um token de 30 min de `/api/conexoes/token`; o item criado volta para `POST /api/conexoes`, que confere que ele foi criado para este usuário (`clientUserId`) e faz a primeira importação. `src/server/openfinance.ts` traz contas (saldo; limite, fatura, fechamento e vencimento do cartão), lançamentos (12 meses na primeira vez, depois os últimos 30 dias de novo para pegar pendentes que mudaram) e investimentos, numa só transação sob `proximaRev`, então chegam aos outros aparelhos pelo sync. Lançamentos são reconhecidos pelo `externalId`: o banco atualiza data e valor, mas categoria e descrição editadas ficam; um lançamento igual já importado por arquivo é vinculado em vez de duplicado. Categorias: regras e histórico do usuário primeiro, depois a categoria da Pluggy (`src/lib/openfinance.ts`). Atualizações chegam por webhook (`/api/webhooks/pluggy`, processado com `after()`) e por um cron diário (`/api/cron/sincronizar`). Desconectar apaga o item na Pluggy (revoga o consentimento) e mantém contas e lançamentos.
- **Assistente** (`/assistente`): chat em que o Claude (`claude-opus-5-5`, esforço `medium`, com fallback do servidor em caso de recusa) responde sobre os dados do usuário usando sete ferramentas só de leitura (`src/lib/assistente/consultas.ts`: resumo do período, busca de lançamentos, contas e saldos, orçamentos, parcelas, evolução mensal, metas e plano do mês). As ferramentas devolvem totais já calculados, para o modelo não somar nada sozinho. O loop é o tool runner do SDK (`src/server/assistente.ts`), com a resposta repassada em NDJSON à medida que chega. Só funciona depois de uma autorização própria (`consentimentos`, documento `assistente`, revogável na tela), porque envia lançamentos à Anthropic. Conversas ficam em `conversas`/`mensagens_chat` (fora do sync), entram na exportação de dados e cada pergunta consome a cota `mensagensMes` do plano.
- **Planos**: `src/lib/planos.ts` define Grátis, Pro e Premium e seus limites; `src/server/planos.ts` lê o plano (`assinaturas`, sem linha = Grátis) e consome cotas de forma atômica (`uso`). O resumo por IA, as perguntas ao Assistente e o número de bancos conectados usam o limite; e o número de agentes ativos também. Ainda não há cobrança.
- **Agentes** (`/agentes`): rotinas que o servidor roda sozinho e que geram avisos: vigia de orçamento, lembrete de fatura, gasto fora do padrão, detetive de assinaturas, saldo baixo, acompanhamento de metas e resumo semanal. As regras são funções puras em `src/lib/agentes/regras.ts` (catálogo e parâmetros em `catalogo.ts`); `src/server/agentes.ts` roda os agentes ativos, grava os avisos em `avisos` e, se a pessoa pediu, manda um e-mail com os novos. Cada aviso tem uma `chave` única por pessoa, então rodar de novo não repete aviso. Rodam no cron diário (`/api/cron/agentes`), depois de cada sincronização do Open Finance que traz lançamentos (só os que dependem de lançamentos) e na hora em que a pessoa liga ou muda um agente. O resumo semanal manda só agregados à IA e, sem chave, usa um texto montado localmente. Agentes e avisos chegam ao cliente pelo sync, como as conexões: só o servidor os altera.

| Rota                                                  | O quê                                                         |
| ----------------------------------------------------- | ------------------------------------------------------------- |
| `POST /api/auth/cadastro` · `entrar` · `sair`         | Conta e sessão                                                |
| `GET /api/estado`                                     | Todos os dados do usuário e a revisão atual                   |
| `POST /api/sync`                                      | Lote de alterações (upserts e exclusões por coleção)          |
| `GET /api/sync?desde=N`                               | O que mudou no servidor depois da revisão N                   |
| `POST /api/auth/verificar-email` · `…/reenviar`       | Confirma o e-mail pelo token; reenvia o link                  |
| `POST /api/auth/esqueci` · `redefinir`                | Pede o link de redefinição; troca a senha pelo token          |
| `POST /api/consentimentos`                            | Aceite da versão atual dos Termos/Política                    |
| `GET /api/conta/exportar` · `POST /api/conta/excluir` | Exportar os dados (JSON) e excluir a conta                    |
| `POST /api/exemplo`                                   | Substitui os dados pelos de exemplo                           |
| `POST /api/resumo`                                    | Resumo do mês com Claude (só agregados; cota diária do plano) |

- **Metas** (`/metas`): objetivos de economia com valor, prazo opcional e aportes (coleção `metas`, sincronizada como regras e orçamentos; aportes num `jsonb`). O valor guardado é a soma dos aportes ou o saldo de uma conta ou investimento vinculado. `src/lib/metas.ts` calcula, sem efeitos colaterais, quanto guardar por mês (sobre o que faltava no começo do mês, para guardar agora não baixar a meta do próprio mês), o ritmo (média dos aportes nos últimos meses; o valor inicial não entra) e a situação (no ritmo, abaixo, concluída, prazo vencido). O **plano do mês** usa a média dos últimos três meses completos: renda, cobranças fixas (repetidas em todos os meses com valor parecido), parcelas que ainda vão cair, o resto como dia a dia e o que as metas pedem, chegando na sobra prevista. Aparece em Metas, num resumo no Início, na ferramenta `metas_e_plano` do assistente e no agente de metas.

## Como está organizado

| Caminho                                        | O quê                                                                                                                                                                                                                |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/app/(app)/*/page.tsx` · `src/app/(auth)/` | As 8 telas (Início, Lançamentos, Importar, Orçamentos, Relatórios, Contas, Compartilhadas, Configurações) e as de entrar/criar conta                                                                                 |
| `src/app/globals.css`                          | Tokens do tema em variáveis CSS (trocam no claro/escuro) expostos ao Tailwind via `@theme` — `bg-card`, `text-accent-700`, `text-md`… sem precisar de `dark:`                                                        |
| `src/components/ui/`                           | Primitivos de interface (Button, Input/Select/Field, Card/Section, Tag, Segmented, Switch, ProgressBar, Dialog, Table, ColumnChart). Variantes com `cva`; `cn()` (`src/lib/cn.ts`) junta classes e resolve conflitos |
| `src/components/layout/`                       | Shell: sidebar ≥ 960px, barra inferior e folha "Mais" no celular, indicador de sincronização                                                                                                                         |
| `src/components/lancamentos/`                  | Linha de lançamento e os diálogos (detalhe, gasto em dinheiro, regra)                                                                                                                                                |
| `src/app/(app)/*/_components/`                 | Partes de cada tela (etapas da importação, abas de configurações, gráficos de relatórios)                                                                                                                            |
| `src/lib/store.tsx`                            | Estado do app no cliente + fila de sincronização com o servidor                                                                                                                                                      |
| `src/db/` · `drizzle/`                         | Schema do Postgres e migrações                                                                                                                                                                                       |
| `docs/DEPLOY.md` · `vercel.json`               | Deploy na Vercel                                                                                                                                                                                                     |
| `src/server/`                                  | Autenticação, validação (Zod) e acesso a dados                                                                                                                                                                       |
| `src/lib/derive.ts`                            | Regras de negócio: despesas ignoram neutros, saldo, "quanto posso gastar", orçamentos, parcelas                                                                                                                      |
| `src/lib/import/`                              | Parsers OFX/CSV/PDF, normalização de estabelecimento, detecção de Pix PF, parcelas, fatura e transferência própria, categorização (regras → histórico → palavras-chave) e duplicatas                                 |
| `src/app/api/resumo/route.ts`                  | Resumo do mês com Claude — recebe só agregados, nunca lançamentos                                                                                                                                                    |
| `public/exemplos/`                             | Arquivos de exemplo usados pelos botões "Teste com um exemplo"                                                                                                                                                       |

## O que ainda é provisório

- **Carga inicial**: `GET /api/estado` traz todos os lançamentos do usuário; para históricos grandes, paginar por período.
- **PDF**: leitura por texto com heurística genérica (`dd/mm descrição valor`); layouts específicos por banco e o fallback com LLM ainda não existem. OFX e CSV são os formatos confiáveis.
- **Categorização automática**: tabela de palavras-chave, não um modelo treinado.
- **Compartilhadas**: o grupo é salvo na conta de quem o criou; gastos da outra pessoa, convites e acerto ainda não são compartilhados entre contas reais.
- **Ícone do Pix**: losango provisório — trocar pelo oficial do manual de marca do BCB.
