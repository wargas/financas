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
  tipos,
}: {
  de: string;
  ate: string;
  busca?: string | null;
  tipos?: DespezzasTransacao["type"][];
}): Promise<DespezzasTransacao[]> {
  const { data } = await despezzas.get<DespezzasTransacao[]>("/v1/transactions", {
    params: {
      date_start: de,
      date_end: ate,
      search: busca || undefined,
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
