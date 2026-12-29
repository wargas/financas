import "server-only";

import { and, eq, gte, inArray, isNotNull, lt, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { categoria, lancamento, lancamentoFatura } from "@/lib/db/schema";
import { vencimentoNoMes } from "@/lib/assinaturas/calculo";
import { assinaturasDoUsuario } from "@/lib/assinaturas/queries";
import { hojeISO } from "@/lib/datas";
import { mesDaFatura, somarMesesFatura } from "./ciclo";
import { totaisNoApp } from "./compras";
import {
  cartoesDoDespezzas,
  faturaGuardada,
  type CartaoFatura,
  type FaturasDoAno,
} from "./despezzas";
import { projetarFatura } from "./projecao-calculo";

/** Quantas faturas anteriores entram na média das compras à vista. */
const ANTERIORES = 3;

/** Projeção da fatura aberta de um cartão no fechamento, em reais. */
export type FaturaProjetadaNoFechamento = {
  cartaoId: string;
  mes: string; // YYYY-MM do vencimento
  fechamento: string;
  /** Já na fatura: o maior entre a soma no app e o valor no banco. */
  atual: number;
  fonte: "app" | "banco";
  /** Assinaturas do cartão que vencem até o fechamento e ainda não estão na fatura. */
  assinaturas: number;
  /** Média das compras à vista das faturas anteriores e a parte dela que ainda falta. */
  mediaAVista: number;
  aVistaEstimado: number;
  diasRestantes: number;
  diasCiclo: number;
  projetada: number;
};

const centavos = (v: number) => Math.round(v * 100);

/**
 * A projeção da fatura aberta (status "aberta" nos dados do Despezzas) de cada
 * cartão, por id do cartão. Cartões sem fatura aberta guardada ficam de fora.
 */
export async function faturasProjetadas(
  userId: string,
  dados: Pick<FaturasDoAno, "cartoes" | "meses">,
): Promise<Record<string, FaturaProjetadaNoFechamento>> {
  const hoje = hojeISO();
  const abertas = dados.cartoes.flatMap((c) => {
    for (const m of dados.meses) {
      const f = m.faturas[c.id];
      if (f?.status === "OPEN") return [{ cartao: c, mes: m.mes, fatura: f }];
    }
    return [];
  });
  if (!abertas.length) return {};

  const meses = [...new Set(abertas.map((a) => a.mes))].sort();
  const primeiro = somarMesesFatura(meses[0], -ANTERIORES);
  const [noApp, aVista, assinaturas, lancadas] = await Promise.all([
    totaisNoApp(userId, meses),
    // Compras à vista (uma parcela) de cada cartão e fatura, desde a mais antiga
    // que entra na média; receitas (estornos) abatem.
    db
      .select({
        cartaoId: lancamento.origemId,
        fatura: lancamentoFatura.faturaMes,
        total: sql<string>`sum(case when ${categoria.tipo} = 'receita' then -${lancamentoFatura.valorCentavos} else ${lancamentoFatura.valorCentavos} end)`,
      })
      .from(lancamentoFatura)
      .innerJoin(lancamento, eq(lancamento.id, lancamentoFatura.lancamentoId))
      .innerJoin(categoria, eq(categoria.id, lancamento.categoriaId))
      .where(
        and(
          eq(lancamento.userId, userId),
          eq(lancamento.formaPagamento, "cartao"),
          eq(lancamento.semEfeito, false),
          inArray(
            lancamento.origemId,
            abertas.map((a) => a.cartao.id),
          ),
          eq(lancamentoFatura.totalParcelas, 1),
          gte(lancamentoFatura.faturaMes, `${primeiro}-01`),
          lt(lancamentoFatura.faturaMes, `${meses.at(-1)}-01`),
        ),
      )
      .groupBy(lancamento.origemId, lancamentoFatura.faturaMes),
    assinaturasDoUsuario(userId),
    // Meses de assinatura que já estão numa fatura no app (já somam em noApp).
    db
      .selectDistinct({
        assinaturaId: lancamento.assinaturaId,
        competencia: lancamento.competencia,
      })
      .from(lancamento)
      .innerJoin(
        lancamentoFatura,
        eq(lancamentoFatura.lancamentoId, lancamento.id),
      )
      .where(
        and(
          eq(lancamento.userId, userId),
          eq(lancamento.semEfeito, false),
          isNotNull(lancamento.assinaturaId),
        ),
      ),
  ]);
  const aVistaPor = new Map(
    aVista.map((r) => [
      `${r.cartaoId}:${r.fatura.slice(0, 7)}`,
      Number(r.total),
    ]),
  );
  const jaNaFatura = new Set(
    lancadas.map((l) => `${l.assinaturaId}:${l.competencia.slice(0, 7)}`),
  );

  /** Assinaturas do cartão que vencem depois de hoje e até o fechamento, nesta fatura. */
  const assinaturasAte = (
    cartao: CartaoFatura,
    mes: string,
    fechamento: string,
  ) => {
    let total = 0;
    for (const a of assinaturas) {
      if (a.cartao?.id !== cartao.id) continue;
      for (const competencia of [
        hoje.slice(0, 7),
        somarMesesFatura(hoje.slice(0, 7), 1),
      ]) {
        if (jaNaFatura.has(`${a.id}:${competencia}`)) continue;
        const [ano, m] = competencia.split("-").map(Number);
        const vence = vencimentoNoMes(a.diaVencimento, ano, m);
        if (vence <= hoje || vence >= fechamento) continue;
        if (mesDaFatura(vence, cartao) !== mes) continue;
        total += centavos(a.valor);
      }
    }
    return total;
  };

  return Object.fromEntries(
    abertas.map(({ cartao, mes, fatura }) => {
      const r = projetarFatura({
        hoje,
        fechamento: fatura.fechamento,
        noApp: centavos(noApp[`${cartao.id}:${mes}`]?.valor ?? 0),
        banco: centavos(fatura.valor),
        aVistaAnteriores: Array.from(
          { length: ANTERIORES },
          (_, i) =>
            aVistaPor.get(`${cartao.id}:${somarMesesFatura(mes, -(i + 1))}`) ??
            0,
        ),
        assinaturas: assinaturasAte(cartao, mes, fatura.fechamento),
      });
      return [
        cartao.id,
        {
          cartaoId: cartao.id,
          mes,
          fechamento: fatura.fechamento,
          atual: r.atual / 100,
          fonte: r.fonte,
          assinaturas: r.assinaturas / 100,
          mediaAVista: r.mediaAVista / 100,
          aVistaEstimado: r.aVistaEstimado / 100,
          diasRestantes: r.diasRestantes,
          diasCiclo: r.diasCiclo,
          projetada: r.projetada / 100,
        },
      ];
    }),
  );
}

/**
 * A projeção de uma fatura (cartão e mês do vencimento), se ela é a aberta pelo
 * que está guardado; senão null.
 */
export async function projecaoDaFatura(
  userId: string,
  cartaoId: string,
  mes: string,
) {
  const guardada = await faturaGuardada(userId, cartaoId, mes);
  const { fatura } = guardada;
  if (fatura?.status !== "OPEN") return null;
  const cartao =
    guardada.cartao ??
    (await cartoesDoDespezzas(userId)).find((c) => c.id === cartaoId);
  if (!cartao) return null;
  const r = await faturasProjetadas(userId, {
    cartoes: [cartao],
    meses: [{ mes, faturas: { [cartaoId]: fatura } }],
  });
  return r[cartaoId] ?? null;
}
