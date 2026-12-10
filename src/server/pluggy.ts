import "server-only";

/**
 * Cliente mínimo da API da Pluggy (Open Finance). Só no servidor: usa o
 * client secret. Referência: https://docs.pluggy.ai/reference
 */

const BASE = "https://api.pluggy.ai";

export const pluggyConfigurada = () =>
  !!process.env.PLUGGY_CLIENT_ID && !!process.env.PLUGGY_CLIENT_SECRET;

export class PluggyErro extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/* ── Autenticação: a API key vale 2 h; renova com folga ───────────────────── */

let chave: { valor: string; ate: number } | undefined;

async function apiKey(): Promise<string> {
  if (chave && chave.ate > Date.now()) return chave.valor;
  if (!pluggyConfigurada()) throw new PluggyErro(503, "Pluggy não configurada");
  const res = await fetch(`${BASE}/auth`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      clientId: process.env.PLUGGY_CLIENT_ID,
      clientSecret: process.env.PLUGGY_CLIENT_SECRET,
    }),
    cache: "no-store",
  });
  if (!res.ok) throw new PluggyErro(res.status, `auth falhou (${res.status})`);
  const { apiKey } = (await res.json()) as { apiKey: string };
  chave = { valor: apiKey, ate: Date.now() + 100 * 60_000 };
  return apiKey;
}

async function chamar<T>(
  caminho: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  for (let tentativa = 0; ; tentativa++) {
    const res = await fetch(`${BASE}${caminho}`, {
      method: init.method ?? "GET",
      headers: {
        "X-API-KEY": await apiKey(),
        "Content-Type": "application/json",
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: "no-store",
    });
    // Chave vencida antes da hora: pede outra uma vez.
    if (res.status === 401 && tentativa === 0) {
      chave = undefined;
      continue;
    }
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      throw new PluggyErro(
        res.status,
        `${init.method ?? "GET"} ${caminho.split("?")[0]} → ${res.status} ${txt.slice(0, 200)}`,
      );
    }
    return (await res.json()) as T;
  }
}

/* ── Tipos (só os campos usados) ─────────────────────────────────────────── */

export interface PluggyItem {
  id: string;
  status: string;
  executionStatus?: string;
  clientUserId?: string | null;
  consentExpiresAt?: string | null;
  lastUpdatedAt?: string | null;
  error?: { code?: string; message?: string } | null;
  connector: {
    id: number;
    name: string;
    imageUrl?: string;
    primaryColor?: string;
    isSandbox?: boolean;
  };
}

export interface PluggyConta {
  id: string;
  type: "BANK" | "CREDIT";
  subtype?: string;
  name: string;
  marketingName?: string | null;
  number?: string | null;
  balance: number;
  creditData?: {
    brand?: string | null;
    creditLimit?: number | null;
    availableCreditLimit?: number | null;
    balanceCloseDate?: string | null;
    balanceDueDate?: string | null;
  } | null;
}

export interface PluggyTransacao {
  id: string;
  date: string;
  description: string;
  descriptionRaw?: string | null;
  amount: number;
  type: "DEBIT" | "CREDIT";
  status?: "POSTED" | "PENDING";
  category?: string | null;
  creditCardMetadata?: {
    installmentNumber?: number | null;
    totalInstallments?: number | null;
  } | null;
}

export interface PluggyInvestimento {
  id: string;
  name: string;
  type: string;
  subtype?: string | null;
  balance: number;
  status?: string | null;
  dueDate?: string | null;
  issuer?: string | null;
  institution?: { name?: string | null } | null;
}

/* ── Chamadas ────────────────────────────────────────────────────────────── */

/** Token de 30 min para o widget (Pluggy Connect) no navegador. */
export const criarConnectToken = (o: {
  clientUserId: string;
  itemId?: string;
  webhookUrl?: string;
}) =>
  chamar<{ accessToken: string }>("/connect_token", {
    method: "POST",
    body: {
      ...(o.itemId ? { itemId: o.itemId } : {}),
      options: {
        clientUserId: o.clientUserId,
        avoidDuplicates: true,
        ...(o.webhookUrl ? { webhookUrl: o.webhookUrl } : {}),
      },
    },
  });

export const buscarItem = (id: string) =>
  chamar<PluggyItem>(`/items/${encodeURIComponent(id)}`);

/** Pede ao banco dados novos (o resultado chega depois, por webhook ou consulta). */
export const atualizarItem = (id: string) =>
  chamar<PluggyItem>(`/items/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: {},
  });

export const excluirItem = (id: string) =>
  chamar<unknown>(`/items/${encodeURIComponent(id)}`, { method: "DELETE" });

export async function listarContas(itemId: string) {
  const r = await chamar<{ results: PluggyConta[] }>(
    `/accounts?itemId=${encodeURIComponent(itemId)}&pageSize=500`,
  );
  return r.results;
}

/** Todas as transações da conta a partir de `desde` (yyyy-mm-dd), paginando pelo cursor. */
export async function listarTransacoes(accountId: string, desde: string) {
  const out: PluggyTransacao[] = [];
  let caminho = `/v2/transactions?accountId=${encodeURIComponent(accountId)}&dateFrom=${desde}`;
  for (let i = 0; i < 100; i++) {
    const r = await chamar<{ results: PluggyTransacao[]; next: string | null }>(
      caminho,
    );
    out.push(...r.results);
    if (!r.next) break;
    caminho = r.next.startsWith("?")
      ? `/v2/transactions${r.next}`
      : r.next.startsWith("/")
        ? r.next
        : `/v2/transactions?accountId=${encodeURIComponent(accountId)}&dateFrom=${desde}&after=${encodeURIComponent(r.next)}`;
  }
  return out;
}

export async function listarInvestimentos(itemId: string) {
  const out: PluggyInvestimento[] = [];
  for (let page = 1; page <= 20; page++) {
    const r = await chamar<{
      results: PluggyInvestimento[];
      totalPages?: number;
    }>(
      `/investments?itemId=${encodeURIComponent(itemId)}&pageSize=500&page=${page}`,
    );
    out.push(...r.results);
    if (!r.totalPages || page >= r.totalPages) break;
  }
  return out;
}
