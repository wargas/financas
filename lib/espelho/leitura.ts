import "server-only";

import { and, asc, between, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  despezzasEspelhoCartao,
  despezzasEspelhoConta,
  despezzasEspelhoStatus,
  despezzasEspelhoTransacao,
} from "@/lib/db/schema";
import type { DespezzasTransacao } from "@/lib/despezzas";

// Leitura do espelho do Despezzas (ver sincronizar.ts). Cada função devolve null
// quando o espelho não serve (nunca sincronizado, desatualizado ou sem cobrir o
// período): aí quem chamou consulta a API, como antes.

/** Depois disso sem sincronizar (serviço parado?), o espelho deixa de ser usado. */
const VALIDADE_MS =
  Number(process.env.ESPELHO_VALIDADE_HORAS || 6) * 60 * 60 * 1000;

export type EstadoEspelho = {
  sincronizadoEm: string | null;
  tentadoEm: string;
  erro: string | null;
  de: string | null;
  ate: string | null;
  transacoes: number;
  /** Sincronizado há pouco o bastante para o app ler dele. */
  valido: boolean;
};

export async function estadoEspelho(
  userId: string,
): Promise<EstadoEspelho | null> {
  const [s] = await db
    .select()
    .from(despezzasEspelhoStatus)
    .where(eq(despezzasEspelhoStatus.userId, userId));
  if (!s) return null;
  return {
    sincronizadoEm: s.sincronizadoEm?.toISOString() ?? null,
    tentadoEm: s.tentadoEm.toISOString(),
    erro: s.erro,
    de: s.de,
    ate: s.ate,
    transacoes: s.transacoes,
    valido:
      !!s.sincronizadoEm &&
      Date.now() - s.sincronizadoEm.getTime() < VALIDADE_MS,
  };
}

async function espelhoValido(
  userId: string,
  periodo?: { de: string; ate: string },
) {
  const e = await estadoEspelho(userId);
  if (!e?.valido || !e.de || !e.ate) return false;
  return !periodo || (periodo.de >= e.de && periodo.ate <= e.ate);
}

/** Escapa % e _ para usar o texto num LIKE. */
const literal = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/** Como GET /v1/transactions, a partir do espelho. */
export async function transacoesDoEspelho(
  userId: string,
  filtro: {
    de: string;
    ate: string;
    busca?: string | null;
    origem?: string | null;
    tipos?: DespezzasTransacao["type"][];
  },
): Promise<DespezzasTransacao[] | null> {
  if (!(await espelhoValido(userId, filtro))) return null;
  const t = despezzasEspelhoTransacao;
  const condicoes: (SQL | undefined)[] = [
    eq(t.userId, userId),
    between(t.data, filtro.de, filtro.ate),
  ];
  const busca = filtro.busca?.trim();
  if (busca) {
    // Como a API: no título, na descrição e no estabelecimento; sem diferenciar
    // maiúsculas, mas diferenciando acentos ("cafe" não acha "café").
    const padrao = `%${literal(busca)}%`;
    const contem = (campo: SQL) =>
      sql`${campo} collate utf8mb4_0900_as_ci like ${padrao}`;
    condicoes.push(
      or(
        contem(sql`${t.titulo}`),
        contem(sql`${t.descricao}`),
        contem(sql`json_unquote(json_extract(${t.dados}, '$.merchant_name'))`),
      ),
    );
  }
  const [qual, origemId] = filtro.origem?.split(":") ?? [];
  if (qual === "conta" && origemId) condicoes.push(eq(t.contaId, origemId));
  if (qual === "cartao" && origemId) condicoes.push(eq(t.cartaoId, origemId));
  if (filtro.tipos?.length) condicoes.push(inArray(t.tipo, filtro.tipos));

  const rows = await db
    .select({ dados: t.dados })
    .from(t)
    .where(and(...condicoes))
    .orderBy(asc(t.data), asc(t.id));
  return rows.map((r) => r.dados as DespezzasTransacao);
}

/** Contas como GET /v1/accounts as devolve, a partir do espelho. */
export async function contasDoEspelho<T>(userId: string): Promise<T[] | null> {
  if (!(await espelhoValido(userId))) return null;
  const rows = await db
    .select({ dados: despezzasEspelhoConta.dados })
    .from(despezzasEspelhoConta)
    .where(eq(despezzasEspelhoConta.userId, userId))
    .orderBy(asc(despezzasEspelhoConta.id));
  return rows.map((r) => r.dados as T);
}

/** Cartões como GET /v1/credit-card os devolve, a partir do espelho. */
export async function cartoesDoEspelho<T>(userId: string): Promise<T[] | null> {
  if (!(await espelhoValido(userId))) return null;
  const rows = await db
    .select({ dados: despezzasEspelhoCartao.dados })
    .from(despezzasEspelhoCartao)
    .where(eq(despezzasEspelhoCartao.userId, userId))
    .orderBy(asc(despezzasEspelhoCartao.id));
  return rows.map((r) => r.dados as T);
}
