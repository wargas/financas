import "server-only";

import { and, eq, gte, isNotNull, isNull, lte } from "drizzle-orm";
import { db } from "../db";
import { caixaMovimento, lancamento, lancamentoFatura } from "../db/schema";
import { assinaturasDoUsuario } from "../assinaturas/queries";
import { vencimentoNoMes as vencimentoDaAssinatura } from "../assinaturas/calculo";
import { saldoNoDia } from "../caixa/queries";
import { hojeISO, somarDiasISO } from "../datas";
import {
  falaDaFatura,
  origemFatura,
  vencimentoNoMes,
} from "../faturas/caixa";
import { mesDaFatura, somarMesesFatura } from "../faturas/ciclo";
import { totaisNoApp } from "../faturas/compras";
import { faturasDosMeses } from "../faturas/despezzas";
import { faturasProjetadas } from "../faturas/projecao";
import { projetarSaldo, valorDaFatura, type EventoProjecao } from "./calculo";
import {
  HORIZONTE_PADRAO,
  type FaturaProjetada,
  type Horizonte,
  type Projecao,
} from "./tipos";

/**
 * Projeção do saldo do caixa do dia de hoje até o fim do `horizonte`-ésimo mês
 * (contando o atual). Entra:
 * - o saldo de hoje (tudo no caixa até hoje);
 * - o que já está lançado no caixa depois de hoje;
 * - cada fatura de cartão com vencimento no período que ainda não está no caixa
 *   (nem exportada, nem lançada à mão com "fatura" e o nome do cartão no mês do
 *   vencimento) e não está paga no banco: vale o maior entre a soma no app (com as
 *   assinaturas do cartão que ainda não estão em nenhuma fatura) e o que falta
 *   pagar no banco; na fatura aberta, a projeção no fechamento (que soma as
 *   compras à vista esperadas até lá), se for maior.
 */
export async function projecaoDeSaldo(
  userId: string,
  horizonte: Horizonte = HORIZONTE_PADRAO,
): Promise<Projecao> {
  const hoje = hojeISO();
  const mesAtual = hoje.slice(0, 7);
  const meses = Array.from({ length: horizonte }, (_, i) =>
    somarMesesFatura(mesAtual, i),
  );
  const ate = somarDiasISO(`${somarMesesFatura(meses.at(-1)!, 1)}-01`, -1);

  const [saldoHoje, movimentos, despezzas, noApp, assinaturas, lancadas] =
    await Promise.all([
      saldoNoDia(userId, hoje),
      db
        .select({
          data: caixaMovimento.data,
          descricao: caixaMovimento.descricao,
          tipo: caixaMovimento.tipo,
          valorCentavos: caixaMovimento.valorCentavos,
          origem: caixaMovimento.origem,
        })
        .from(caixaMovimento)
        .where(
          and(
            eq(caixaMovimento.userId, userId),
            gte(caixaMovimento.data, `${mesAtual}-01`),
            lte(caixaMovimento.data, ate),
            // Transferências entre contas não mudam o saldo total.
            isNull(caixaMovimento.transferenciaId),
          ),
        ),
      faturasDosMeses(userId, meses),
      totaisNoApp(userId, meses),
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

  const cartoes = despezzas.cartoes;
  // A fatura aberta de cada cartão entra pela projeção no fechamento.
  const projetadas = await faturasProjetadas(userId, despezzas);
  const doMes = new Map(despezzas.meses.map((m) => [m.mes, m.faturas]));

  // Assinaturas do cartão por fatura ("<cartão>:<mês>"), em centavos. Desde o mês
  // passado: a cobrada no fim do mês pode cair numa fatura do período.
  const jaNaFatura = new Set(
    lancadas.map((l) => `${l.assinaturaId}:${l.competencia.slice(0, 7)}`),
  );
  const assinaturasPorFatura = new Map<string, number>();
  for (const a of assinaturas) {
    const cartao = a.cartao && cartoes.find((c) => c.id === a.cartao!.id);
    if (!cartao) continue;
    for (const competencia of [somarMesesFatura(mesAtual, -1), ...meses]) {
      if (jaNaFatura.has(`${a.id}:${competencia}`)) continue;
      const [ano, mes] = competencia.split("-").map(Number);
      const fatura = mesDaFatura(
        vencimentoDaAssinatura(a.diaVencimento, ano, mes),
        cartao,
      );
      const chave = `${cartao.id}:${fatura}`;
      assinaturasPorFatura.set(
        chave,
        (assinaturasPorFatura.get(chave) ?? 0) + Math.round(a.valor * 100),
      );
    }
  }

  const amanha = somarDiasISO(hoje, 1);
  const faturas: FaturaProjetada[] = [];
  for (const mes of meses)
    for (const cartao of cartoes) {
      if (mes < cartao.desde) continue;
      const banco = doMes.get(mes)?.[cartao.id] ?? null;
      if (banco?.status === "PAID") continue;
      const vencimento =
        banco?.vencimento ?? vencimentoNoMes(mes, cartao.diaVencimento);
      const noCaixa = movimentos.some(
        (m) =>
          m.origem === origemFatura(cartao.id, mes) ||
          (m.origem === null &&
            m.tipo === "saida" &&
            m.data.startsWith(vencimento.slice(0, 7)) &&
            falaDaFatura(m.descricao, cartao)),
      );
      if (noCaixa) continue;

      const chave = `${cartao.id}:${mes}`;
      const app = Math.round((noApp[chave]?.valor ?? 0) * 100);
      const assin = assinaturasPorFatura.get(chave) ?? 0;
      const saldoBanco = banco ? Math.round(banco.saldo * 100) : null;
      const doApp = valorDaFatura(app + assin, saldoBanco);
      const projetada =
        projetadas[cartao.id]?.mes === mes ? projetadas[cartao.id] : null;
      const projetadaCentavos = projetada
        ? Math.round(projetada.projetada * 100)
        : 0;
      const { valor, fonte } =
        projetadaCentavos > doApp.valor
          ? { valor: projetadaCentavos, fonte: "projecao" as const }
          : doApp;
      if (valor <= 0) continue;
      // Já venceu: só entra se o banco diz que falta pagar (vai para amanhã).
      const atrasada = vencimento <= hoje;
      if (atrasada && !(saldoBanco && saldoBanco > 0)) continue;
      faturas.push({
        cartaoId: cartao.id,
        cartao: cartao.nome,
        mes,
        data: atrasada ? amanha : vencimento,
        valor: valor / 100,
        noApp: app / 100,
        assinaturas: assin / 100,
        banco: saldoBanco === null ? null : saldoBanco / 100,
        aVistaEstimado: fonte === "projecao" ? projetada!.aVistaEstimado : 0,
        fonte,
        atrasada,
      });
    }
  faturas.sort(
    (a, b) => a.data.localeCompare(b.data) || a.cartao.localeCompare(b.cartao),
  );

  const eventos: EventoProjecao[] = [
    ...movimentos
      .filter((m) => m.data > hoje)
      .map((m) => ({
        data: m.data,
        valor: m.tipo === "entrada" ? m.valorCentavos : -m.valorCentavos,
        fatura: false,
        descricao: m.descricao,
      })),
    ...faturas.map((f) => ({
      data: f.data,
      valor: -Math.round(f.valor * 100),
      fatura: true,
      descricao: `Fatura ${f.cartao} · ${f.mes.slice(5)}/${f.mes.slice(0, 4)}`,
    })),
  ];
  const r = projetarSaldo({ hoje, ate, saldoHoje, eventos });

  return {
    hoje,
    ate,
    horizonte,
    saldoHoje,
    ...r,
    faturas,
    erro: despezzas.erro,
  };
}
