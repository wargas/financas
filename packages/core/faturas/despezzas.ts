import "server-only";

import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "../db";
import { despezzasCache } from "../db/schema";
import {
  cartoesBrutos,
  clienteDespezzas,
  mensagemErroDespezzas,
} from "../despezzas";
import { cartoesDoEspelho } from "../espelho/leitura";
import { hojeISO, somarMesesISO } from "../datas";
import { mesDaFatura, type CicloCartao } from "./ciclo";
import type { DespezzasTransacao } from "../despezzas";
import { ErroDeUsuario } from "../erros";
import { chaveExterna } from "../importacao/despezzas";
import { faturasDasChaves } from "./compras";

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
  /** Logo do banco (URL); ausente em dados guardados antes de existir. */
  logo?: string | null;
  /** Conta do Despezzas que paga a fatura; ausente em dados guardados antes de existir. */
  contaId?: string | null;
  /**
   * Não está mais no Despezzas: fica guardado (com os dados da última consulta)
   * só para mostrar as faturas pelas compras no app. Ver `faturas/removidos`.
   */
  removido?: boolean;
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
    logo?: string | null;
    account_id?: string | null;
    connection?: {
      bank_name?: string | null;
      bank_icon?: string | null;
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
          logo: c.logo ?? c.connection?.bank_icon ?? null,
          contaId: c.account_id ?? null,
        }))
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    };
  } catch (e) {
    return { ok: false, erro: mensagemErroDespezzas(e) };
  }
}

type Bill = {
  status: StatusFatura;
  expiring_date: string;
  closing_date: string;
  value: number;
  paid: number;
  balance: number;
  isPending?: boolean;
};

/** Fatura do cartão no mês de vencimento, com as transações dela (GET /v2/bills/show-by-card). */
async function buscarFatura(userId: string, cartaoId: string, mes: string) {
  const despezzas = await clienteDespezzas(userId);
  const { data } = await despezzas.get<{
    bill?: Bill | null;
    transactions?: DespezzasTransacao[] | null;
  }>(`/v2/bills/show-by-card/${cartaoId}`, {
    params: { date: `${mes}-01` },
  });
  return data;
}

function paraFatura(b: Bill): Fatura {
  return {
    status: b.status,
    vencimento: b.expiring_date.slice(0, 10),
    fechamento: b.closing_date.slice(0, 10),
    valor: (b.value || b.paid || 0) / 100,
    pago: (b.paid ?? 0) / 100,
    saldo: (b.balance ?? 0) / 100,
    emAberto: !!b.isPending,
  };
}

async function consultarFatura(
  userId: string,
  cartaoId: string,
  mes: string,
): Promise<Resultado<Fatura | null>> {
  try {
    const { bill } = await buscarFatura(userId, cartaoId, mes);
    return { ok: true, dados: bill ? paraFatura(bill) : null };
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

/**
 * Os cartões consultados agora, mais os guardados antes que sumiram do Despezzas
 * (marcados como removidos, sem limite disponível). Um removido que volta a
 * aparecer deixa de ser removido.
 */
function comRemovidos(novos: CartaoFatura[], anteriores?: CartaoFatura[]) {
  const ids = new Set(novos.map((c) => c.id));
  return [
    ...novos,
    ...(anteriores ?? [])
      .filter((c) => !ids.has(c.id))
      .map((c) => ({ ...c, removido: true, disponivel: null })),
  ];
}

const ativos = (cartoes: CartaoFatura[]) => cartoes.filter((c) => !c.removido);

/** Todos os cartões guardados, inclusive os removidos do Despezzas. */
export async function cartoesGuardados(userId: string) {
  return (
    (await lerCache<CartaoFatura[]>(userId, [CHAVE_CARTOES])).get(CHAVE_CARTOES)
      ?.dados ?? []
  );
}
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
  if (guardado) return ativos(guardado.dados);
  const r = await consultarCartoes(userId);
  if (!r.ok) return [];
  await gravarCache(userId, [{ chave: CHAVE_CARTOES, dados: r.dados }]);
  return r.dados;
}

/**
 * Fatura aberta (mês YYYY-MM do vencimento) de cada cartão, pelo que está guardado:
 * a de status "aberta" entre o mês passado e daqui a dois meses. Cartões sem fatura
 * aberta guardada ficam de fora.
 */
export async function faturasAbertas(userId: string, cartaoIds: string[]) {
  const mesAtual = hojeISO().slice(0, 7);
  const pares = cartaoIds.flatMap((id) =>
    [-1, 0, 1, 2].map((n) => ({
      id,
      mes: somarMesesISO(`${mesAtual}-01`, n).slice(0, 7),
    })),
  );
  const guardadas = await lerCache<{ fatura: Fatura | null }>(
    userId,
    pares.map((p) => chaveFatura(p.id, p.mes)),
  );
  const abertas = new Map<string, string>();
  for (const p of pares)
    if (
      !abertas.has(p.id) &&
      guardadas.get(chaveFatura(p.id, p.mes))?.dados.fatura?.status === "OPEN"
    )
      abertas.set(p.id, p.mes);
  return abertas;
}

export type CicloDoCartao = {
  ciclo: CicloCartao;
  faturaAberta: string | null;
};

/** Ciclo (fechamento e vencimento) e fatura aberta de cada cartão do Despezzas. */
export async function ciclosDosCartoes(
  userId: string,
): Promise<Map<string, CicloDoCartao>> {
  const cartoes = await cartoesDoDespezzas(userId);
  const abertas = await faturasAbertas(
    userId,
    cartoes.map((c) => c.id),
  );
  return new Map(
    cartoes.map((c) => [
      c.id,
      {
        ciclo: {
          diaFechamento: c.diaFechamento,
          diaVencimento: c.diaVencimento,
        },
        faturaAberta: abertas.get(c.id) ?? null,
      },
    ]),
  );
}

/** Do mês passado a daqui a dois meses (YYYY-MM): onde ficam as faturas abertas e a pagar. */
export function mesesRecentes(hoje = hojeISO()) {
  return [-1, 0, 1, 2].map((n) =>
    somarMesesISO(`${hoje.slice(0, 7)}-01`, n).slice(0, 7),
  );
}

/** As faturas dos meses recentes (ver mesesRecentes), como faturasDosMeses. */
export function faturasRecentes(
  userId: string,
  opcoes: { atualizar?: boolean } = {},
) {
  return faturasDosMeses(userId, mesesRecentes(), opcoes);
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
  // Com o espelho, os cartões vêm sempre dele (é local e está em dia).
  if (!cartoes || atualizar || (await cartoesDoEspelho(userId))) {
    const r = await consultarCartoes(userId);
    if (r.ok) {
      const dados = comRemovidos(r.dados, cartoes?.dados);
      await gravarCache(userId, [{ chave: CHAVE_CARTOES, dados }]);
      cartoes = { dados, atualizadoEm: new Date() };
    } else if (cartoes)
      erro = r.erro; // mantém os cartões guardados
    else return { cartoes: [], meses: [], atualizadoEm: null, erro: r.erro };
  }
  datas.push(cartoes.atualizadoEm);
  // Os removidos do Despezzas ficam fora daqui (totais, projeção, alertas).
  const doDespezzas = ativos(cartoes.dados);

  const pares = meses.flatMap((mes) =>
    doDespezzas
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
    cartoes: doDespezzas,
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
  if (cartao.removido)
    throw new ErroDeUsuario("Este cartão foi removido do Despezzas.");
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

/**
 * Fatura (YYYY-MM do vencimento) em que o banco pôs cada compra do Despezzas, pelas
 * transações das faturas do cartão, consultadas na hora: a estimada (pelo ciclo) e
 * as vizinhas, porque o banco às vezes lança a compra depois do fechamento na fatura
 * que fechou. `itens` traz a chave de importação (despezzas:<id>:<data>), o cartão e
 * o mês estimado; as chaves não achadas ficam de fora. Falhas de consulta são
 * ignoradas (vale a estimativa).
 */
export async function faturasDoBanco(
  userId: string,
  itens: { chave: string; cartaoId: string; mes: string }[],
): Promise<Map<string, string>> {
  const pares = new Map<string, { cartaoId: string; mes: string }>();
  for (const i of itens)
    for (const n of [-1, 0, 1]) {
      const mes = somarMesesISO(`${i.mes}-01`, n).slice(0, 7);
      pares.set(`${i.cartaoId}:${mes}`, { cartaoId: i.cartaoId, mes });
    }
  const lista = [...pares.values()];
  const respostas = await emLotes(
    lista.map(
      (p) => () => buscarFatura(userId, p.cartaoId, p.mes).catch(() => null),
    ),
    4,
  );
  const procuradas = new Set(itens.map((i) => i.chave));
  const r = new Map<string, string>();
  respostas.forEach((resp, k) => {
    for (const t of resp?.transactions ?? []) {
      const chave = chaveExterna(t);
      if (procuradas.has(chave) && !t.is_hidden_duplicate)
        r.set(chave, lista[k].mes);
    }
  });
  return r;
}

/** Dias antes do fechamento cadastrado em que o banco pode já ter fechado a fatura. */
const DIAS_FECHAMENTO_ANTECIPADO = 5;

export type FaturaAtualizada = {
  cartaoId: string;
  cartao: string;
  mes: string;
  anterior: number | null;
  fatura: Fatura | null;
};

/**
 * Atualiza (consulta de novo no Despezzas e guarda) as faturas abertas dos cartões
 * em que entraram as compras: a fatura calculada pela data de cada compra e a que
 * está guardada como aberta, se for outra (perto do fechamento as duas podem
 * diferir). Pagamentos de fatura não contam. Devolve as faturas consultadas.
 */
export async function atualizarFaturasDasCompras(
  userId: string,
  compras: DespezzasTransacao[],
): Promise<FaturaAtualizada[]> {
  const doCartao = compras.filter((t) => t.credit_card && !t.is_bill_payment);
  if (!doCartao.length) return [];
  const cartoes = new Map(
    (await cartoesDoDespezzas(userId)).map((c) => [c.id, c]),
  );

  const meses = new Map<string, Set<string>>(); // cartão → meses
  for (const t of doCartao) {
    const cartao = cartoes.get(t.credit_card!.id);
    if (!cartao) continue;
    const data = t.date.slice(0, 10);
    const mes = mesDaFatura(data, cartao);
    if (mes < cartao.desde) continue;
    const mesesDoCartao = meses.get(cartao.id) ?? new Set<string>();
    mesesDoCartao.add(mes);
    // O banco às vezes fecha alguns dias antes do dia cadastrado (fim de semana,
    // feriado): perto do fechamento, a compra pode ter ido para a fatura seguinte.
    const dia = Number(data.slice(8, 10));
    if (
      dia < cartao.diaFechamento &&
      dia >= cartao.diaFechamento - DIAS_FECHAMENTO_ANTECIPADO
    )
      mesesDoCartao.add(somarMesesISO(`${mes}-01`, 1).slice(0, 7));
    meses.set(cartao.id, mesesDoCartao);
  }
  if (!meses.size) return [];

  // A fatura guardada como aberta, entre um mês antes e dois depois das calculadas.
  const vizinhas = [...meses].flatMap(([id, ms]) =>
    [...ms].flatMap((m) =>
      [-1, 0, 1, 2].map((n) => ({
        id,
        mes: somarMesesISO(`${m}-01`, n).slice(0, 7),
      })),
    ),
  );
  const guardadas = await lerCache<{ fatura: Fatura | null }>(
    userId,
    vizinhas.map((v) => chaveFatura(v.id, v.mes)),
  );
  for (const v of vizinhas)
    if (
      guardadas.get(chaveFatura(v.id, v.mes))?.dados.fatura?.status === "OPEN"
    )
      meses.get(v.id)!.add(v.mes);

  const pares = [...meses].flatMap(([id, ms]) =>
    [...ms].sort().map((mes) => ({ id, mes })),
  );
  const respostas = await emLotes(
    pares.map((p) => () => consultarFatura(userId, p.id, p.mes)),
    4,
  );
  const atualizadas: FaturaAtualizada[] = [];
  const novas: { chave: string; dados: { fatura: Fatura | null } }[] = [];
  pares.forEach((p, i) => {
    const r = respostas[i];
    if (!r.ok) return; // continua valendo o que estava guardado
    const chave = chaveFatura(p.id, p.mes);
    novas.push({ chave, dados: { fatura: r.dados } });
    atualizadas.push({
      cartaoId: p.id,
      cartao: cartoes.get(p.id)!.nome,
      mes: p.mes,
      anterior: guardadas.get(chave)?.dados.fatura?.valor ?? null,
      fatura: r.dados,
    });
  });
  await gravarCache(userId, novas);
  // Só é erro se nenhuma consulta deu certo.
  const falha = respostas.find((r) => !r.ok);
  if (!atualizadas.length && falha && !falha.ok)
    throw new ErroDeUsuario(falha.erro);
  return atualizadas;
}

export type CompraDaFatura = {
  id: string;
  /** Data da compra (YYYY-MM-DD). */
  data: string;
  titulo: string;
  categoria: string | null;
  /** "3/10" nas compras parceladas. */
  parcela: string | null;
  /** Em reais; negativo nos créditos (estornos, reembolsos). */
  valor: number;
  /** Já está no app: as faturas (YYYY-MM) do lançamento ligado a ela (vazio = sem fatura). Ausente = não está ligada a nenhum. */
  noApp?: { faturas: string[] };
};

export type ComprasDaFatura = {
  fatura: Fatura | null;
  /** Da mais recente para a mais antiga; sem os pagamentos da fatura. */
  compras: CompraDaFatura[];
  /** Pagamentos da fatura lançados no cartão, em reais. */
  pagamentos: number;
};

/**
 * Compras de uma fatura (cartão e mês de vencimento), consultadas na hora no
 * Despezzas: a resposta da fatura já traz as transações dela.
 */
export async function comprasDaFatura(
  userId: string,
  cartaoId: string,
  mes: string,
): Promise<ComprasDaFatura> {
  let dados: Awaited<ReturnType<typeof buscarFatura>>;
  try {
    dados = await buscarFatura(userId, cartaoId, mes);
  } catch (e) {
    throw new ErroDeUsuario(mensagemErroDespezzas(e));
  }
  const transacoes = (dados.transactions ?? []).filter(
    (t) => !t.is_hidden_duplicate,
  );
  const doCartao = transacoes.filter((t) => !t.is_bill_payment);
  const noApp = await faturasDasChaves(userId, doCartao.map(chaveExterna));
  const compras = doCartao
    .map((t) => ({
      id: t.id,
      data: t.date.slice(0, 10),
      titulo: t.title || t.description || "Sem descrição",
      categoria: t.category?.name ?? null,
      parcela:
        t.installments > 1 && t.installment_number
          ? `${t.installment_number}/${t.installments}`
          : null,
      valor: (t.is_expense ? t.amount : -t.amount) / 100,
      ...(noApp.has(chaveExterna(t)) && {
        noApp: { faturas: noApp.get(chaveExterna(t)) ?? [] },
      }),
    }))
    .sort((a, b) => b.data.localeCompare(a.data));
  const pagamentos =
    transacoes
      .filter((t) => t.is_bill_payment)
      .reduce((s, t) => s + t.amount, 0) / 100;
  return {
    fatura: dados.bill ? paraFatura(dados.bill) : null,
    compras,
    pagamentos,
  };
}
