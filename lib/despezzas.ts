import "server-only";
import axios, { type AxiosInstance } from "axios";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { despezzasCredencial } from "@/lib/db/schema";
import { decifrar } from "@/lib/cripto";
import {
  cartoesDoEspelho,
  contasDoEspelho,
  transacoesDoEspelho,
} from "@/lib/espelho/leitura";
import { ErroDeUsuario } from "@/lib/erros";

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
  /** Duplicata escondida pelo Despezzas. */
  is_hidden_duplicate?: boolean | null;
  category_id: string | null;
  category: { id: string; name: string } | null;
  account: { id: string; name: string } | null;
  credit_card: { id: string; name: string } | null;
};

/**
 * Lançamentos entre `de` e `ate` (YYYY-MM-DD, ambos inclusivos), opcionalmente
 * filtrados por trecho do título/descrição. Lê do espelho quando ele cobre o
 * período; senão, consulta a API.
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
  const espelhadas = await transacoesDoEspelho(userId, {
    de,
    ate,
    busca,
    origem,
    tipos,
  });
  if (espelhadas) return espelhadas;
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

type Lista<T> = T[] | { data: T[] };
const itens = <T>(d: Lista<T>) => (Array.isArray(d) ? d : d.data);

/** GET /v1/accounts, do espelho quando houver. */
async function contasBrutas<T>(userId: string): Promise<T[]> {
  const espelhadas = await contasDoEspelho<T>(userId);
  if (espelhadas) return espelhadas;
  const despezzas = await clienteDespezzas(userId);
  return itens((await despezzas.get<Lista<T>>("/v1/accounts")).data);
}

/** GET /v1/credit-card, do espelho quando houver. */
export async function cartoesBrutos<T>(userId: string): Promise<T[]> {
  const espelhados = await cartoesDoEspelho<T>(userId);
  if (espelhados) return espelhados;
  const despezzas = await clienteDespezzas(userId);
  return itens((await despezzas.get<Lista<T>>("/v1/credit-card")).data);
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
  type Item = {
    id: string;
    name: string;
    connection?: { bank_name?: string } | null;
  };
  const [contas, cartoes] = await Promise.all([
    contasBrutas<Item>(userId),
    cartoesBrutos<Item>(userId),
  ]);
  const paraOrigem = (i: Item): OrigemDespezzas => ({
    id: i.id,
    nome: i.name,
    banco: i.connection?.bank_name ?? null,
  });
  const porNome = (a: OrigemDespezzas, b: OrigemDespezzas) =>
    a.nome.localeCompare(b.nome, "pt-BR");
  return {
    contas: contas.map(paraOrigem).sort(porNome),
    cartoes: cartoes.map(paraOrigem).sort(porNome),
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
  const contas = await contasBrutas<Conta>(userId);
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
