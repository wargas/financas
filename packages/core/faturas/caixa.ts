import "server-only";

import { and, eq, gte, isNull, like, lt } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { caixaMovimento } from "../db/schema";
import { intervaloDoMes, lerMes, mesValido } from "../datas";
import { ErroDeUsuario } from "../erros";
import {
  contaConhecida,
  contaPadrao,
  contasDoCaixaOuVazio,
} from "../caixa/contas";
import { totaisNoApp } from "./compras";
import { cartaoRemovido } from "./removidos";
import {
  cartoesDoDespezzas,
  faturaGuardada,
  type CartaoFatura,
} from "./despezzas";

/** De onde vem o valor lançado no caixa: a fatura do banco ou a soma das compras no app. */
export type FonteValorFatura = "banco" | "app";

export const origemFatura = (cartaoId: string, mes: string) =>
  `fatura:${cartaoId}:${mes}`;

const normalizar = (t: string) =>
  t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function descricaoFatura(c: Pick<CartaoFatura, "nome" | "banco">) {
  return (c.banco ? `Fatura ${c.nome} (${c.banco})` : `Fatura ${c.nome}`).slice(
    0,
    200,
  );
}

/** Valor (em reais) de cada fatura do ano que já está no caixa, pela chave "<cartão>:<mês>". */
export async function faturasNoCaixa(userId: string, ano: number) {
  const rows = await db
    .select({
      origem: caixaMovimento.origem,
      valorCentavos: caixaMovimento.valorCentavos,
    })
    .from(caixaMovimento)
    .where(
      and(
        eq(caixaMovimento.userId, userId),
        like(caixaMovimento.origem, `fatura:%:${ano}-%`),
      ),
    );
  return Object.fromEntries(
    rows.map((r) => [r.origem!.slice("fatura:".length), r.valorCentavos / 100]),
  );
}

/**
 * Se a descrição de uma saída lançada à mão fala da fatura deste cartão: tem
 * "fatura" e o nome do cartão inteiro, ou a primeira palavra do banco
 * ("Bradesco Pessoa Física" → "bradesco").
 */
export function falaDaFatura(
  descricao: string,
  cartao: Pick<CartaoFatura, "nome" | "banco">,
) {
  const d = normalizar(descricao);
  const palavras = new Set(d.split(/[^a-z0-9]+/));
  const banco = cartao.banco
    ? normalizar(cartao.banco).split(/[^a-z0-9]+/)[0]
    : null;
  return (
    palavras.has("fatura") &&
    (d.includes(normalizar(cartao.nome)) || (!!banco && palavras.has(banco)))
  );
}

/** Dia do vencimento no mês (YYYY-MM), sem passar do último dia do mês. */
export function vencimentoNoMes(mes: string, dia: number) {
  const [a, m] = mes.split("-").map(Number);
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return `${mes}-${String(Math.min(Math.max(dia, 1), ultimo)).padStart(2, "0")}`;
}

/**
 * Lança a fatura no fluxo de caixa como saída no vencimento, com o valor do banco
 * ou o apurado no app (soma das compras ligadas à fatura). Se o pagamento dela
 * já está no caixa (exportado antes, ou lançado à mão no mesmo mês com "fatura" e
 * o nome do cartão ou do banco na descrição), só atualiza o valor.
 */
export async function exportarFaturaParaCaixa(
  userId: string,
  cartaoId: string,
  mes: string,
  fonte: FonteValorFatura = "banco",
) {
  const id = z.string().min(1).max(60).parse(cartaoId);
  const m = mesValido(mes);
  if (!m) throw new ErroDeUsuario("Mês inválido");
  const guardada = await faturaGuardada(userId, id, m);
  const { fatura } = guardada;
  const cartao =
    guardada.cartao ??
    (fonte === "app"
      ? ((await cartoesDoDespezzas(userId)).find((c) => c.id === id) ??
        (await cartaoRemovido(userId, id)))
      : undefined);
  if (!cartao) throw new ErroDeUsuario("Cartão não encontrado");
  if (!fatura?.vencimento && !cartao.diaVencimento)
    throw new ErroDeUsuario(
      "Sem o dia de vencimento deste cartão (removido do Despezzas): lance a fatura no caixa à mão.",
    );

  let valor: number;
  if (fonte === "app") {
    valor = (await totaisNoApp(userId, [m]))[`${id}:${m}`]?.valor ?? 0;
    if (valor <= 0)
      throw new ErroDeUsuario("Não há compras no app para lançar nesta fatura");
  } else {
    if (!fatura || !fatura.valor)
      throw new ErroDeUsuario("Fatura não encontrada");
    valor = fatura.valor;
  }
  // Sem a fatura do banco, vence no dia de vencimento do cartão naquele mês.
  const vencimento =
    fatura?.vencimento ?? vencimentoNoMes(m, cartao.diaVencimento);

  const origem = origemFatura(id, m);
  const valorCentavos = Math.round(valor * 100);
  const [vinculado] = await db
    .select({
      id: caixaMovimento.id,
      valorCentavos: caixaMovimento.valorCentavos,
      contaId: caixaMovimento.contaId,
    })
    .from(caixaMovimento)
    .where(
      and(eq(caixaMovimento.userId, userId), eq(caixaMovimento.origem, origem)),
    );

  let existente = vinculado;
  if (!existente) {
    // Pagamento lançado à mão: saída do mês do vencimento que fala da fatura deste cartão.
    const { inicio, fim } = intervaloDoMes(lerMes(vencimento.slice(0, 7)));
    const candidatos = await db
      .select({
        id: caixaMovimento.id,
        descricao: caixaMovimento.descricao,
        valorCentavos: caixaMovimento.valorCentavos,
        contaId: caixaMovimento.contaId,
      })
      .from(caixaMovimento)
      .where(
        and(
          eq(caixaMovimento.userId, userId),
          eq(caixaMovimento.tipo, "saida"),
          isNull(caixaMovimento.origem),
          isNull(caixaMovimento.transferenciaId),
          gte(caixaMovimento.data, inicio),
          lt(caixaMovimento.data, fim),
        ),
      );
    const doCartao = candidatos.filter((c) =>
      falaDaFatura(c.descricao, cartao),
    );
    if (doCartao.length === 1) existente = doCartao[0];
  }

  // Sai da conta que paga o cartão no Despezzas; sem ela, da conta padrão.
  const contas = await contasDoCaixaOuVazio(userId);
  const contaDaFatura = async () =>
    contaConhecida(contas, cartao.contaId) ?? (await contaPadrao(userId));

  if (existente) {
    // Se a conta do pagamento foi removida do Despezzas, passa para a atual.
    const trocarConta =
      contas.length > 0 && !contaConhecida(contas, existente.contaId);
    await db
      .update(caixaMovimento)
      .set({
        valorCentavos,
        origem,
        ...(trocarConta && { contaId: await contaDaFatura() }),
      })
      .where(
        and(
          eq(caixaMovimento.id, existente.id),
          eq(caixaMovimento.userId, userId),
        ),
      );
    return {
      acao: "atualizado" as const,
      anterior: existente.valorCentavos / 100,
      valor,
      mes: vencimento.slice(0, 7),
    };
  }
  const contaId = await contaDaFatura();
  await db.insert(caixaMovimento).values({
    userId,
    data: vencimento,
    descricao: descricaoFatura(cartao),
    tipo: "saida",
    valorCentavos,
    competencia: `${vencimento.slice(0, 7)}-01`,
    origem,
    contaId,
  });
  return {
    acao: "adicionado" as const,
    anterior: null,
    valor,
    mes: vencimento.slice(0, 7),
  };
}
