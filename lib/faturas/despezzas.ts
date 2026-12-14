import "server-only";

import { inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { despezzasCache } from "@/lib/db/schema";
import { despezzas, mensagemErroDespezzas } from "@/lib/despezzas";
import { ErroDeUsuario } from "@/lib/resultado";

// Faturas de cartão do Despezzas. Não há listagem: é uma consulta por cartão e mês
// (o mês do vencimento). As respostas ficam guardadas no banco (despezzas_cache) e
// só são consultadas de novo quando o usuário pede: a API limita as requisições
// (120 por minuto) e um ano faz até 12 por cartão.

export type CartaoFatura = {
  id: string;
  nome: string;
  banco: string | null;
  diaFechamento: number;
  diaVencimento: number;
  /** Primeiro mês (YYYY-MM) com dados: a primeira importação do banco ou a criação do cartão. */
  desde: string;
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

async function consultarCartoes(): Promise<Resultado<CartaoFatura[]>> {
  type Cartao = {
    id: string;
    name: string;
    closing_date: string;
    expiring_date: string;
    createdAt: string;
    connection?: {
      bank_name?: string | null;
      import_date?: string | null;
    } | null;
  };
  try {
    const { data } = await despezzas.get<Cartao[] | { data: Cartao[] }>(
      "/v1/credit-card",
    );
    return {
      ok: true,
      dados: (Array.isArray(data) ? data : data.data)
        .map((c) => ({
          id: c.id,
          nome: c.name,
          banco: c.connection?.bank_name ?? null,
          diaFechamento: Number(c.closing_date),
          diaVencimento: Number(c.expiring_date),
          desde: (c.connection?.import_date ?? c.createdAt).slice(0, 7),
        }))
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    };
  } catch (e) {
    return { ok: false, erro: mensagemErroDespezzas(e) };
  }
}

async function consultarFatura(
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

async function lerCache<T>(chaves: string[]) {
  const mapa = new Map<string, Guardado<T>>();
  if (!chaves.length) return mapa;
  const rows = await db
    .select({
      chave: despezzasCache.chave,
      dados: despezzasCache.dados,
      atualizadoEm: despezzasCache.atualizadoEm,
    })
    .from(despezzasCache)
    .where(inArray(despezzasCache.chave, chaves));
  for (const r of rows)
    mapa.set(r.chave, { dados: r.dados as T, atualizadoEm: r.atualizadoEm });
  return mapa;
}

async function gravarCache(itens: { chave: string; dados: unknown }[]) {
  if (!itens.length) return;
  await db
    .insert(despezzasCache)
    .values(itens.map((i) => ({ ...i, atualizadoEm: new Date() })))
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
  ano: number,
  opcoes: { atualizar?: boolean } = {},
) {
  const meses = Array.from(
    { length: 12 },
    (_, i) => `${ano}-${String(i + 1).padStart(2, "0")}`,
  );
  return faturasDosMeses(meses, opcoes);
}

/** Como faturasDoAno, para meses quaisquer (YYYY-MM). */
export async function faturasDosMeses(
  meses: string[],
  { atualizar = false }: { atualizar?: boolean } = {},
): Promise<FaturasDoAno> {
  const datas: Date[] = [];

  let erro: string | null = null;
  let cartoes = (await lerCache<CartaoFatura[]>([CHAVE_CARTOES])).get(
    CHAVE_CARTOES,
  );
  if (!cartoes || atualizar) {
    const r = await consultarCartoes();
    if (r.ok) {
      await gravarCache([{ chave: CHAVE_CARTOES, dados: r.dados }]);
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
    pares.map((p) => p.chave),
  );

  // Se a consulta de alguma falhar, continua valendo o que estava guardado.
  const faltando = atualizar
    ? pares
    : pares.filter((p) => !guardadas.has(p.chave));
  const respostas = await emLotes(
    faltando.map((p) => () => consultarFatura(p.cartaoId, p.mes)),
    4,
  );
  const novas: { chave: string; dados: { fatura: Fatura | null } }[] = [];
  faltando.forEach((p, i) => {
    const r = respostas[i];
    if (r.ok) novas.push({ chave: p.chave, dados: { fatura: r.dados } });
    else erro ??= r.erro;
  });
  await gravarCache(novas);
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
export async function faturaGuardada(cartaoId: string, mes: string) {
  const chave = chaveFatura(cartaoId, mes);
  const cache = await lerCache<CartaoFatura[] | { fatura: Fatura | null }>([
    CHAVE_CARTOES,
    chave,
  ]);
  const cartao = (
    cache.get(CHAVE_CARTOES)?.dados as CartaoFatura[] | undefined
  )?.find((c) => c.id === cartaoId);
  const fatura =
    (cache.get(chave)?.dados as { fatura: Fatura | null } | undefined)
      ?.fatura ?? null;
  return { cartao, fatura };
}

/** Consulta de novo no Despezzas uma fatura só e guarda o resultado. */
export async function atualizarFatura(cartaoId: string, mes: string) {
  const { cartao, fatura: anterior } = await faturaGuardada(cartaoId, mes);
  if (!cartao) throw new ErroDeUsuario("Cartão não encontrado");
  const r = await consultarFatura(cartaoId, mes);
  if (!r.ok) throw new ErroDeUsuario(r.erro);
  await gravarCache([
    { chave: chaveFatura(cartaoId, mes), dados: { fatura: r.dados } },
  ]);
  return {
    cartao: cartao.nome,
    anterior: anterior?.valor ?? null,
    valor: r.dados?.valor ?? null,
  };
}
