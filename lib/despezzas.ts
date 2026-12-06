import "server-only";
import axios from "axios";

// Cliente da API Despezzas (https://docs.despezzas.com). Só roda no servidor.
// Autenticação HTTP Basic: token = usuário, secret = senha.
export const despezzas = axios.create({
  baseURL: "https://api.despezzas.com",
  timeout: 20_000,
  auth: {
    username: process.env.DESPEZZAS_TOKEN!,
    password: process.env.DESPEZZAS_SECRET!,
  },
  headers: { Accept: "application/json" },
});

export async function getMe() {
  const { data } = await despezzas.get("/v1/me");
  return data;
}

/** Campos usados de GET /v1/transactions (valores em centavos, datas ISO UTC). */
export type DespezzasTransacao = {
  id: string;
  title: string;
  description: string | null;
  date: string;
  projected_date: string;
  type: "FIXED" | "RECURRENT" | "PARCELLED" | "TRANSFER";
  is_expense: boolean;
  amount: number;
  total: number;
  paid: boolean;
  installment_number: number | null;
  installments: number;
  is_bill_payment: boolean | null;
  is_previous_balance: boolean | null;
  category_id: string | null;
  category: { id: string; name: string } | null;
  account: { id: string; name: string } | null;
  credit_card: { id: string; name: string } | null;
};

/**
 * Lançamentos entre `de` e `ate` (YYYY-MM-DD, ambos inclusivos), opcionalmente
 * filtrados por trecho do título/descrição.
 */
export async function buscarTransacoes({
  de,
  ate,
  busca,
  origem,
  tipos,
}: {
  de: string;
  ate: string;
  busca?: string | null;
  /** "conta:<id>" ou "cartao:<id>" */
  origem?: string | null;
  tipos?: DespezzasTransacao["type"][];
}): Promise<DespezzasTransacao[]> {
  const [qual, origemId] = origem?.split(":") ?? [];
  const { data } = await despezzas.get<DespezzasTransacao[]>("/v1/transactions", {
    params: {
      date_start: de,
      date_end: ate,
      search: busca || undefined,
      account_ids: qual === "conta" ? origemId : undefined,
      credit_card_ids: qual === "cartao" ? origemId : undefined,
      types: tipos?.join(","),
      order_by: "date",
      order: "asc",
    },
  });
  return data;
}

export function mensagemErroDespezzas(e: unknown) {
  if (axios.isAxiosError(e)) {
    const status = e.response?.status;
    if (status === 401 || status === 403) return "Credenciais do Despezzas inválidas ou sem permissão.";
    if (status === 429) return "Limite de requisições do Despezzas atingido. Aguarde um minuto.";
    if (status) return `O Despezzas respondeu com erro ${status}.`;
    return "Não foi possível conectar ao Despezzas.";
  }
  return "Erro ao consultar o Despezzas.";
}

export type OrigemDespezzas = { id: string; nome: string; banco: string | null };

/** Contas e cartões do Despezzas (para filtrar a importação). */
export async function listarOrigens(): Promise<{ contas: OrigemDespezzas[]; cartoes: OrigemDespezzas[] }> {
  type Item = { id: string; name: string; connection?: { bank_name?: string } | null };
  const [contas, cartoes] = await Promise.all([
    despezzas.get<Item[]>("/v1/accounts"),
    despezzas.get<Item[] | { data: Item[] }>("/v1/credit-card"),
  ]);
  const lista = (d: Item[] | { data: Item[] }) => (Array.isArray(d) ? d : d.data);
  const paraOrigem = (i: Item): OrigemDespezzas => ({ id: i.id, nome: i.name, banco: i.connection?.bank_name ?? null });
  const porNome = (a: OrigemDespezzas, b: OrigemDespezzas) => a.nome.localeCompare(b.nome, "pt-BR");
  return {
    contas: lista(contas.data).map(paraOrigem).sort(porNome),
    cartoes: lista(cartoes.data).map(paraOrigem).sort(porNome),
  };
}
