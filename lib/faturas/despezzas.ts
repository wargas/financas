import "server-only";

import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { despezzasCache } from "@/lib/db/schema";
import {
  cartoesBrutos,
  clienteDespezzas,
  mensagemErroDespezzas,
} from "@/lib/despezzas";
import { cartoesDoEspelho } from "@/lib/espelho/leitura";
import { ErroDeUsuario } from "@/lib/resultado";

// Faturas de cartão do Despezzas. Não há listagem: é uma consulta por cartão e mês
// (o mês do vencimento). As respostas ficam guardadas no banco (despezzas_cache) e
// só são consultadas de novo quando o usuário pede: a API limita as requisições
// (120 por minuto) e um ano faz até 12 por cartão. Cada usuário tem o seu cache,
// consultado com as próprias credenciais.

export type CartaoFatura = {
  id: string;
  nome: string;
  banco: string | null;
  diaFechamento: number;
  diaVencimento: number;
  /** Primeiro mês (YYYY-MM) com dados: a primeira importação do banco ou a criação do cartão. */
  desde: string;
  /** Limite total e disponível, em reais (null se o Despezzas não informar). Ausentes em dados guardados antes de existirem. */
  limite?: number | null;
  disponivel?: number | null;
  ilimitado?: boolean;
};

export type StatusFatura = "OPEN" | "LATE" | "CLOSED" | "PAID" | "FUTURE";

export type Fatura = {
  status: StatusFatura;
  vencimento: string; // YYYY-MM-DD
  fechamento: string; // YYYY-MM-DD
  /** Valor da fatura, em reais. Se o Despezzas não trouxer o total, usa o valor pago. */
  valor: number;
  pago: number;
  /** Quanto falta pagar. */
  saldo: number;
  /** O banco ainda não fechou a fatura (só em cartões Open Finance). */
  emAberto: boolean;
};

type Resultado<T> = { ok: true; dados: T } | { ok: false; erro: string };

async function consultarCartoes(
  userId: string,
): Promise<Resultado<CartaoFatura[]>> {
  type Cartao = {
    id: string;
    name: string;
    closing_date: string;
    expiring_date: string;
    createdAt: string;
    limit?: number | null;
    available_limit?: number | null;
    is_unlimited?: boolean;
    connection?: {
      bank_name?: string | null;
      import_date?: string | null;
    } | null;
  };
  try {
    // Do espelho, quando houver (ver lib/espelho).
    const cartoes = await cartoesBrutos<Cartao>(userId);
    return {
      ok: true,
      dados: cartoes
        .map((c) => ({
          id: c.id,
          nome: c.name,
          banco: c.connection?.bank_name ?? null,
          diaFechamento: Number(c.closing_date),
          diaVencimento: Number(c.expiring_date),
          desde: (c.connection?.import_date ?? c.createdAt).slice(0, 7),
          // O Despezzas manda os limites em centavos, como as faturas.
          limite: c.limit != null ? c.limit / 100 : null,
          disponivel:
            c.available_limit != null ? c.available_limit / 100 : null,
          ilimitado: c.is_unlimited ?? false,
        }))
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    };
  } catch (e) {
    return { ok: false, erro: mensagemErroDespezzas(e) };
  }
}

async function consultarFatura(
  userId: string,
  cartaoId: string,
  mes: string,
): Promise<Resultado<Fatura | null>> {
  type Bill = {
    status: StatusFatura;
    expiring_date: string;
    closing_date: string;
    value: number;
    paid: number;
    balance: number;
    isPending?: boolean;
  };
  try {
    const despezzas = await clienteDespezzas(userId);
    const { data } = await despezzas.get<{ bill?: Bill | null }>(
      `/v2/bills/show-by-card/${cartaoId}`,
      {
        params: { date: `${mes}-01` },
      },
    );
    const b = data.bill;
    if (!b) return { ok: true, dados: null };
    return {
      ok: true,
      dados: {
        status: b.status,
        vencimento: b.expiring_date.slice(0, 10),
        fechamento: b.closing_date.slice(0, 10),
        valor: (b.value || b.paid || 0) / 100,
        pago: (b.paid ?? 0) / 100,
        saldo: (b.balance ?? 0) / 100,
        emAberto: !!b.isPending,
      },
    };
  } catch (e) {
    return { ok: false, erro: mensagemErroDespezzas(e) };
  }
}

/** Executa as tarefas com no máximo `n` em paralelo. */
async function emLotes<T>(tarefas: (() => Promise<T>)[], n: number) {
  const resultados: T[] = new Array(tarefas.length);
  let proxima = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, tarefas.length) }, async () => {
      while (proxima < tarefas.length) {
        const i = proxima++;
        resultados[i] = await tarefas[i]();
      }
    }),
  );
  return resultados;
}

export type FaturasDoAno = {
  cartoes: CartaoFatura[];
  /** Os meses pedidos (YYYY-MM; os 12 do ano em faturasDoAno), cada um com a fatura de cada cartão (null = sem fatura ou antes do cartão existir). */
  meses: { mes: string; faturas: Record<string, Fatura | null> }[];
  /** Consulta mais antiga ao Despezzas entre os dados exibidos (ISO). */
  atualizadoEm: string | null;
  erro: string | null;
};

type Guardado<T> = { dados: T; atualizadoEm: Date };

async function lerCache<T>(userId: string, chaves: string[]) {
  const mapa = new Map<string, Guardado<T>>();
  if (!chaves.length) return mapa;
  const rows = await db
    .select({
      chave: despezzasCache.chave,
      dados: despezzasCache.dados,
      atualizadoEm: despezzasCache.atualizadoEm,
    })
    .from(despezzasCache)
    .where(
      and(
        eq(despezzasCache.userId, userId),
        inArray(despezzasCache.chave, chaves),
      ),
    );
  for (const r of rows)
    mapa.set(r.chave, { dados: r.dados as T, atualizadoEm: r.atualizadoEm });
  return mapa;
}

async function gravarCache(
  userId: string,
  itens: { chave: string; dados: unknown }[],
) {
  if (!itens.length) return;
  await db
    .insert(despezzasCache)
    .values(itens.map((i) => ({ ...i, userId, atualizadoEm: new Date() })))
    .onDuplicateKeyUpdate({
      set: {
        dados: sql`values(${despezzasCache.dados})`,
        atualizadoEm: sql`values(${despezzasCache.atualizadoEm})`,
      },
    });
}

const CHAVE_CARTOES = "faturas:cartoes";
const chaveFatura = (cartaoId: string, mes: string) =>
  `faturas:${cartaoId}:${mes}`;

/**
 * Faturas do ano, a partir do que está guardado. Só consulta o Despezzas o que
 * ainda não foi guardado, ou tudo do ano quando `atualizar` é verdadeiro.
 */
export function faturasDoAno(
  userId: string,
  ano: number,
  opcoes: { atualizar?: boolean } = {},
) {
  const meses = Array.from(
    { length: 12 },
    (_, i) => `${ano}-${String(i + 1).padStart(2, "0")}`,
  );
  return faturasDosMeses(userId, meses, opcoes);
}

/**
 * Cartões de crédito do Despezzas, do espelho ou do que está guardado (consulta
 * só se ainda não houver nada). Sem credenciais ou com erro na consulta, lista vazia.
 */
export async function cartoesDoDespezzas(
  userId: string,
): Promise<CartaoFatura[]> {
  if (await cartoesDoEspelho(userId)) {
    const r = await consultarCartoes(userId);
    if (r.ok) return r.dados;
  }
  const guardado = (
    await lerCache<CartaoFatura[]>(userId, [CHAVE_CARTOES])
  ).get(CHAVE_CARTOES);
  if (guardado) return guardado.dados;
  const r = await consultarCartoes(userId);
  if (!r.ok) return [];
  await gravarCache(userId, [{ chave: CHAVE_CARTOES, dados: r.dados }]);
  return r.dados;
}

/** Como faturasDoAno, para meses quaisquer (YYYY-MM). */
export async function faturasDosMeses(
  userId: string,
  meses: string[],
  { atualizar = false }: { atualizar?: boolean } = {},
): Promise<FaturasDoAno> {
  const datas: Date[] = [];

  let erro: string | null = null;
  let cartoes = (await lerCache<CartaoFatura[]>(userId, [CHAVE_CARTOES])).get(
    CHAVE_CARTOES,
  );
  if (!cartoes || atualizar) {
    const r = await consultarCartoes(userId);
    if (r.ok) {
      await gravarCache(userId, [{ chave: CHAVE_CARTOES, dados: r.dados }]);
      cartoes = { dados: r.dados, atualizadoEm: new Date() };
    } else if (cartoes)
      erro = r.erro; // mantém os cartões guardados
    else return { cartoes: [], meses: [], atualizadoEm: null, erro: r.erro };
  }
  datas.push(cartoes.atualizadoEm);

  const pares = meses.flatMap((mes) =>
    cartoes.dados
      .filter((c) => mes >= c.desde)
      .map((c) => ({ mes, cartaoId: c.id, chave: chaveFatura(c.id, mes) })),
  );
  const guardadas = await lerCache<{ fatura: Fatura | null }>(
    userId,
    pares.map((p) => p.chave),
  );

  // Se a consulta de alguma falhar, continua valendo o que estava guardado.
  const faltando = atualizar
    ? pares
    : pares.filter((p) => !guardadas.has(p.chave));
  const respostas = await emLotes(
    faltando.map((p) => () => consultarFatura(userId, p.cartaoId, p.mes)),
    4,
  );
  const novas: { chave: string; dados: { fatura: Fatura | null } }[] = [];
  faltando.forEach((p, i) => {
    const r = respostas[i];
    if (r.ok) novas.push({ chave: p.chave, dados: { fatura: r.dados } });
    else erro ??= r.erro;
  });
  await gravarCache(userId, novas);
  for (const n of novas)
    guardadas.set(n.chave, { dados: n.dados, atualizadoEm: new Date() });

  const porMes = new Map(
    meses.map((m) => [m, {} as Record<string, Fatura | null>]),
  );
  for (const p of pares) {
    const g = guardadas.get(p.chave);
    if (!g) continue;
    porMes.get(p.mes)![p.cartaoId] = g.dados.fatura;
    datas.push(g.atualizadoEm);
  }
  const maisAntiga = datas.reduce((a, b) => (b < a ? b : a));
  return {
    cartoes: cartoes.dados,
    meses: meses.map((mes) => ({ mes, faturas: porMes.get(mes)! })),
    atualizadoEm: maisAntiga.toISOString(),
    erro,
  };
}

/** Fatura e cartão como estão guardados (o que a página mostra), sem consultar o Despezzas. */
export async function faturaGuardada(
  userId: string,
  cartaoId: string,
  mes: string,
) {
  const chave = chaveFatura(cartaoId, mes);
  const cache = await lerCache<CartaoFatura[] | { fatura: Fatura | null }>(
    userId,
    [CHAVE_CARTOES, chave],
  );
  const cartao = (
    cache.get(CHAVE_CARTOES)?.dados as CartaoFatura[] | undefined
  )?.find((c) => c.id === cartaoId);
  const fatura =
    (cache.get(chave)?.dados as { fatura: Fatura | null } | undefined)
      ?.fatura ?? null;
  return { cartao, fatura };
}

/** Consulta de novo no Despezzas uma fatura só e guarda o resultado. */
export async function atualizarFatura(
  userId: string,
  cartaoId: string,
  mes: string,
) {
  const { cartao, fatura: anterior } = await faturaGuardada(
    userId,
    cartaoId,
    mes,
  );
  if (!cartao) throw new ErroDeUsuario("Cartão não encontrado");
  const r = await consultarFatura(userId, cartaoId, mes);
  if (!r.ok) throw new ErroDeUsuario(r.erro);
  await gravarCache(userId, [
    { chave: chaveFatura(cartaoId, mes), dados: { fatura: r.dados } },
  ]);
  return {
    cartao: cartao.nome,
    anterior: anterior?.valor ?? null,
    valor: r.dados?.valor ?? null,
  };
}
