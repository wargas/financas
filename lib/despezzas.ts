import "server-only";
import axios, { type AxiosInstance } from "axios";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { despezzasCredencial } from "@/lib/db/schema";
import { decifrar } from "@/lib/cripto";
import { ErroDeUsuario } from "@/lib/resultado";

// Cliente da API Despezzas (https://docs.despezzas.com). Só roda no servidor.
// Autenticação HTTP Basic: token = usuário, secret = senha. Cada usuário usa as
// próprias credenciais, guardadas cifradas no banco (Configurações).

export type ClienteDespezzas = AxiosInstance;

export const MENSAGEM_SEM_CREDENCIAIS =
  "Cadastre suas credenciais do Despezzas em Configurações (menu do usuário, no rodapé da barra lateral).";

/** Usuário sem credenciais do Despezzas cadastradas. */
export class SemCredenciaisDespezzas extends ErroDeUsuario {
  constructor() {
    super(MENSAGEM_SEM_CREDENCIAIS);
  }
}

/** Cliente com as credenciais informadas (usado também para testá-las). */
export function clienteCom(token: string, secret: string): ClienteDespezzas {
  return axios.create({
    baseURL: "https://api.despezzas.com",
    timeout: 20_000,
    auth: { username: token, password: secret },
    headers: { Accept: "application/json" },
  });
}

/** Cliente com as credenciais do usuário; sem elas, lança SemCredenciaisDespezzas. */
export async function clienteDespezzas(
  userId: string,
): Promise<ClienteDespezzas> {
  const [c] = await db
    .select({
      token: despezzasCredencial.tokenCifrado,
      secret: despezzasCredencial.secretCifrado,
    })
    .from(despezzasCredencial)
    .where(eq(despezzasCredencial.userId, userId));
  if (!c) throw new SemCredenciaisDespezzas();
  return clienteCom(decifrar(c.token), decifrar(c.secret));
}

/** Dono das credenciais no Despezzas (GET /v1/me). */
export async function contaDespezzas(cliente: ClienteDespezzas) {
  const { data } = await cliente.get<{
    name?: string | null;
    email?: string | null;
    api_key?: { name?: string | null } | null;
  }>("/v1/me");
  return { nome: data.name ?? null, email: data.email ?? null };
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
export async function buscarTransacoes(
  userId: string,
  {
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
  },
): Promise<DespezzasTransacao[]> {
  const despezzas = await clienteDespezzas(userId);
  const [qual, origemId] = origem?.split(":") ?? [];
  const { data } = await despezzas.get<DespezzasTransacao[]>(
    "/v1/transactions",
    {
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
    },
  );
  return data;
}

export function mensagemErroDespezzas(e: unknown) {
  if (e instanceof ErroDeUsuario) return e.message;
  if (axios.isAxiosError(e)) {
    const status = e.response?.status;
    if (status === 401 || status === 403)
      return "Credenciais do Despezzas inválidas ou sem permissão.";
    if (status === 429)
      return "Limite de requisições do Despezzas atingido. Aguarde um minuto.";
    if (status) return `O Despezzas respondeu com erro ${status}.`;
    return "Não foi possível conectar ao Despezzas.";
  }
  return "Erro ao consultar o Despezzas.";
}

export type OrigemDespezzas = {
  id: string;
  nome: string;
  banco: string | null;
};

/** Contas e cartões do Despezzas (para filtrar a importação). */
export async function listarOrigens(
  userId: string,
): Promise<{ contas: OrigemDespezzas[]; cartoes: OrigemDespezzas[] }> {
  const despezzas = await clienteDespezzas(userId);
  type Item = {
    id: string;
    name: string;
    connection?: { bank_name?: string } | null;
  };
  const [contas, cartoes] = await Promise.all([
    despezzas.get<Item[]>("/v1/accounts"),
    despezzas.get<Item[] | { data: Item[] }>("/v1/credit-card"),
  ]);
  const lista = (d: Item[] | { data: Item[] }) =>
    Array.isArray(d) ? d : d.data;
  const paraOrigem = (i: Item): OrigemDespezzas => ({
    id: i.id,
    nome: i.name,
    banco: i.connection?.bank_name ?? null,
  });
  const porNome = (a: OrigemDespezzas, b: OrigemDespezzas) =>
    a.nome.localeCompare(b.nome, "pt-BR");
  return {
    contas: lista(contas.data).map(paraOrigem).sort(porNome),
    cartoes: lista(cartoes.data).map(paraOrigem).sort(porNome),
  };
}

/** Conta do Despezzas, com saldo em reais. */
export type ContaDespezzas = {
  id: string;
  nome: string;
  banco: string | null;
  logo: string | null;
  /** "CHECKING_ACCOUNT", "SAVINGS_ACCOUNT"… ou null nas contas manuais. */
  subtipo: string | null;
  saldo: number;
  /** Última sincronização com o banco (ou última edição, nas contas manuais). ISO. */
  atualizadaEm: string | null;
  conectada: boolean;
  /** A conexão com o banco pede ação (reconectar, erro de sincronização…). */
  precisaAtencao: boolean;
  noSaldoTotal: boolean;
};

export async function listarContas(userId: string): Promise<ContaDespezzas[]> {
  const despezzas = await clienteDespezzas(userId);
  type Conta = {
    id: string;
    name: string;
    balance: number;
    logo?: string | null;
    subtype?: string | null;
    include_total_balance?: boolean;
    need_update?: boolean;
    last_synced_at?: string | null;
    updatedAt?: string | null;
    connection?: {
      bank_name?: string | null;
      status?: string | null;
      last_update?: string | null;
      need_update?: boolean;
    } | null;
  };
  const { data } = await despezzas.get<Conta[] | { data: Conta[] }>(
    "/v1/accounts",
  );
  const contas = Array.isArray(data) ? data : data.data;
  return contas
    .map((c) => ({
      id: c.id,
      nome: c.name,
      banco: c.connection?.bank_name ?? null,
      logo: c.logo ?? null,
      subtipo: c.subtype ?? null,
      saldo: (c.balance ?? 0) / 100,
      atualizadaEm: c.connection
        ? (c.last_synced_at ?? c.connection.last_update ?? null)
        : (c.updatedAt ?? null),
      conectada: !!c.connection,
      precisaAtencao:
        !!c.connection &&
        (c.connection.status !== "CONNECTED" ||
          !!c.need_update ||
          !!c.connection.need_update),
      noSaldoTotal: c.include_total_balance !== false,
    }))
    .sort((a, b) => b.saldo - a.saldo || a.nome.localeCompare(b.nome, "pt-BR"));
}
