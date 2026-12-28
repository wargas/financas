import "server-only";
import { and, asc, eq, gt, gte, inArray, lt, lte, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { caixaMovimento } from "@/lib/db/schema";
import {
  chaveMes,
  intervaloDoMes,
  somarDiasISO,
  type AnoMes,
} from "@/lib/datas";
import { mesInteiro, type Periodo } from "./periodo";
import {
  vinculoDaOrigem,
  type CaixaDoPeriodo,
  type FiltroCaixaPor,
  type MovimentoCaixa,
  type ResumoDiaCaixa,
  type ResumoMesCaixa,
} from "./tipos";

/**
 * Saldo (em centavos) ao fim do dia anterior a `inicio` (YYYY-MM-DD): a soma de
 * todas as movimentações antes dessa data. O saldo inicial de um período é sempre
 * o saldo final da véspera.
 */
async function saldoFinalAntesDe(userId: string, inicio: string) {
  const [{ soma }] = await db
    .select({ soma: somaComSinal })
    .from(caixaMovimento)
    .where(
      and(eq(caixaMovimento.userId, userId), lt(caixaMovimento.data, inicio)),
    );
  return Number(soma);
}

const somaComSinal = sql<string>`coalesce(sum(case when ${caixaMovimento.tipo} = 'entrada' then ${caixaMovimento.valorCentavos} else -${caixaMovimento.valorCentavos} end), 0)`;

/** Saldo (em reais) ao fim do dia `dia` (YYYY-MM-DD), com tudo até ele. */
export async function saldoNoDia(userId: string, dia: string) {
  return (await saldoFinalAntesDe(userId, somarDiasISO(dia, 1))) / 100;
}

/**
 * Dia futuro (depois de `hoje`) em que o caixa fica mais baixo, com o saldo ao
 * fim dele. Parte do saldo de hoje e percorre as movimentações já registradas
 * para depois; sem nenhuma, null.
 */
export async function caixaMinimoFuturo(
  userId: string,
  hoje: string,
  saldoHoje: number,
): Promise<{ data: string; saldo: number } | null> {
  const dias = await db
    .select({ data: caixaMovimento.data, soma: somaComSinal })
    .from(caixaMovimento)
    .where(
      and(eq(caixaMovimento.userId, userId), gt(caixaMovimento.data, hoje)),
    )
    .groupBy(caixaMovimento.data)
    .orderBy(asc(caixaMovimento.data));

  let saldo = Math.round(saldoHoje * 100);
  let minimo: { data: string; saldo: number } | null = null;
  for (const d of dias) {
    saldo += Number(d.soma);
    if (!minimo || saldo < minimo.saldo) minimo = { data: d.data, saldo };
  }
  return minimo && { data: minimo.data, saldo: minimo.saldo / 100 };
}

/** Colunas de uma movimentação na lista. */
const colunasMovimento = {
  id: caixaMovimento.id,
  data: caixaMovimento.data,
  descricao: caixaMovimento.descricao,
  tipo: caixaMovimento.tipo,
  valorCentavos: caixaMovimento.valorCentavos,
  competencia: caixaMovimento.competencia,
  pago: caixaMovimento.pago,
  origem: caixaMovimento.origem,
};

const paraMovimento = ({
  valorCentavos,
  competencia,
  origem,
  ...m
}: {
  id: number;
  data: string;
  descricao: string;
  tipo: "entrada" | "saida";
  valorCentavos: number;
  competencia: string;
  pago: boolean;
  origem: string | null;
}): MovimentoCaixa => ({
  ...m,
  valor: valorCentavos / 100,
  competencia: competencia.slice(0, 7),
  vinculo: vinculoDaOrigem(origem),
});

/**
 * Caixa do período. Por data: saldo inicial = o final da véspera de `de` e as
 * movimentações com data no período. Por competência: o período vale pelos
 * meses (de `de` a `ate`); saldo inicial = tudo com competência antes, e as
 * movimentações com competência nesses meses, em ordem de data.
 */
export async function caixaDoPeriodo(
  userId: string,
  periodo: Periodo,
  por: FiltroCaixaPor = "data",
): Promise<CaixaDoPeriodo> {
  const { de, ate } = periodo;
  const doUsuario = eq(caixaMovimento.userId, userId);
  const [primeiroMes, ultimoMes] = [
    `${de.slice(0, 7)}-01`,
    `${ate.slice(0, 7)}-01`,
  ];
  const noPeriodo =
    por === "competencia"
      ? and(
          gte(caixaMovimento.competencia, primeiroMes),
          lte(caixaMovimento.competencia, ultimoMes),
        )
      : and(gte(caixaMovimento.data, de), lte(caixaMovimento.data, ate));

  const [saldoCentavos, movimentos] = await Promise.all([
    por === "competencia"
      ? db
          .select({ soma: somaComSinal })
          .from(caixaMovimento)
          .where(and(doUsuario, lt(caixaMovimento.competencia, primeiroMes)))
          .then(([r]) => Number(r.soma))
      : saldoFinalAntesDe(userId, de),
    db
      .select(colunasMovimento)
      .from(caixaMovimento)
      .where(and(doUsuario, noPeriodo))
      .orderBy(asc(caixaMovimento.data), asc(caixaMovimento.id)),
  ]);

  return {
    de,
    ate,
    mes: mesInteiro(periodo),
    por,
    saldoInicial: saldoCentavos / 100,
    movimentos: movimentos.map(paraMovimento),
  };
}

/** Movimentações de um mês (sem saldo), em ordem de data; pela data ou pela competência. */
export async function movimentosDoMes(
  userId: string,
  am: AnoMes,
  por: FiltroCaixaPor = "data",
): Promise<MovimentoCaixa[]> {
  const { inicio, fim } = intervaloDoMes(am);
  const rows = await db
    .select(colunasMovimento)
    .from(caixaMovimento)
    .where(
      and(
        eq(caixaMovimento.userId, userId),
        por === "competencia"
          ? eq(caixaMovimento.competencia, inicio)
          : and(gte(caixaMovimento.data, inicio), lt(caixaMovimento.data, fim)),
      ),
    )
    .orderBy(asc(caixaMovimento.data), asc(caixaMovimento.id));
  return rows.map(paraMovimento);
}

/** As movimentações do usuário com esses ids (as que não existem ficam de fora). */
export async function movimentosPorIds(
  userId: string,
  ids: number[],
): Promise<MovimentoCaixa[]> {
  if (!ids.length) return [];
  const rows = await db
    .select(colunasMovimento)
    .from(caixaMovimento)
    .where(
      and(eq(caixaMovimento.userId, userId), inArray(caixaMovimento.id, ids)),
    )
    .orderBy(asc(caixaMovimento.data), asc(caixaMovimento.id));
  return rows.map(paraMovimento);
}

/**
 * Resumo do caixa por mês no ano: entradas, saídas e saldo no fim do mês
 * (acumulado desde a primeira movimentação). Meses futuros sem movimento ficam
 * sem saldo, para a linha parar no mês atual.
 */
export async function fluxoCaixaDoAno(
  userId: string,
  ano: number,
  mesAtual: string,
): Promise<ResumoMesCaixa[]> {
  const inicio = `${ano}-01-01`;
  const fim = `${ano + 1}-01-01`;
  const mes = sql<number>`month(${caixaMovimento.data})`;
  const [base, somas] = await Promise.all([
    saldoFinalAntesDe(userId, inicio),
    db
      .select({
        mes,
        tipo: caixaMovimento.tipo,
        total: sql<string>`sum(${caixaMovimento.valorCentavos})`,
      })
      .from(caixaMovimento)
      .where(
        and(
          eq(caixaMovimento.userId, userId),
          gte(caixaMovimento.data, inicio),
          lt(caixaMovimento.data, fim),
        ),
      )
      .groupBy(mes, caixaMovimento.tipo),
  ]);
  const total = (m: number, tipo: "entrada" | "saida") =>
    Number(
      somas.find((s) => Number(s.mes) === m && s.tipo === tipo)?.total ?? 0,
    );

  let saldo = base;
  return Array.from({ length: 12 }, (_, i) => {
    const m = i + 1;
    const [entradas, saidas] = [total(m, "entrada"), total(m, "saida")];
    saldo += entradas - saidas;
    const chave = chaveMes({ ano, mes: m });
    const futuroVazio = chave > mesAtual && !entradas && !saidas;
    return {
      mes: chave,
      entradas: entradas / 100,
      saidas: saidas / 100,
      saldo: futuroVazio ? null : saldo / 100,
    };
  });
}

/**
 * Caixa dia a dia no ano: entradas, saídas e saldo no fim de cada dia. O saldo
 * vai até hoje ou até a última movimentação registrada, o que vier depois; além
 * disso fica null, para a linha parar.
 */
export async function fluxoCaixaDiarioDoAno(
  userId: string,
  ano: number,
  hoje: string,
): Promise<ResumoDiaCaixa[]> {
  const inicio = `${ano}-01-01`;
  const fim = `${ano + 1}-01-01`;
  const [base, somas] = await Promise.all([
    saldoFinalAntesDe(userId, inicio),
    db
      .select({
        dia: caixaMovimento.data,
        tipo: caixaMovimento.tipo,
        total: sql<string>`sum(${caixaMovimento.valorCentavos})`,
      })
      .from(caixaMovimento)
      .where(
        and(
          eq(caixaMovimento.userId, userId),
          gte(caixaMovimento.data, inicio),
          lt(caixaMovimento.data, fim),
        ),
      )
      .groupBy(caixaMovimento.data, caixaMovimento.tipo),
  ]);
  const porDia = new Map<string, { entradas: number; saidas: number }>();
  for (const s of somas) {
    const d = porDia.get(s.dia) ?? { entradas: 0, saidas: 0 };
    d[s.tipo === "entrada" ? "entradas" : "saidas"] += Number(s.total);
    porDia.set(s.dia, d);
  }
  const ultimo = [hoje, ...porDia.keys()].reduce((a, b) => (b > a ? b : a));

  const dias: ResumoDiaCaixa[] = [];
  let saldo = base;
  for (let dia = inicio; dia < fim; dia = somarDiasISO(dia, 1)) {
    const { entradas, saidas } = porDia.get(dia) ?? { entradas: 0, saidas: 0 };
    saldo += entradas - saidas;
    dias.push({
      dia,
      entradas: entradas / 100,
      saidas: saidas / 100,
      saldo: dia > ultimo ? null : saldo / 100,
    });
  }
  return dias;
}
