import "server-only";

import { and, eq, gte, isNull, like, lt } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { caixaMovimento } from "@/lib/db/schema";
import { intervaloDoMes, lerMes, mesValido } from "@/lib/datas";
import { ErroDeUsuario } from "@/lib/resultado";
import { faturaGuardada, type CartaoFatura } from "./despezzas";

const origemFatura = (cartaoId: string, mes: string) =>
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
 * Lança a fatura no fluxo de caixa como saída no vencimento. Se o pagamento dela
 * já está no caixa (exportado antes, ou lançado à mão no mesmo mês com "fatura" e
 * o nome do cartão ou do banco na descrição), só atualiza o valor.
 */
export async function exportarFaturaParaCaixa(
  userId: string,
  cartaoId: string,
  mes: string,
) {
  const id = z.string().min(1).max(60).parse(cartaoId);
  const m = mesValido(mes);
  if (!m) throw new ErroDeUsuario("Mês inválido");
  const { cartao, fatura } = await faturaGuardada(userId, id, m);
  if (!cartao || !fatura || !fatura.valor)
    throw new ErroDeUsuario("Fatura não encontrada");

  const origem = origemFatura(id, m);
  const valorCentavos = Math.round(fatura.valor * 100);
  const [vinculado] = await db
    .select({
      id: caixaMovimento.id,
      valorCentavos: caixaMovimento.valorCentavos,
    })
    .from(caixaMovimento)
    .where(
      and(eq(caixaMovimento.userId, userId), eq(caixaMovimento.origem, origem)),
    );

  let existente = vinculado;
  if (!existente) {
    // Pagamento lançado à mão: saída do mês do vencimento que fala da fatura deste cartão.
    const { inicio, fim } = intervaloDoMes(
      lerMes(fatura.vencimento.slice(0, 7)),
    );
    const candidatos = await db
      .select({
        id: caixaMovimento.id,
        descricao: caixaMovimento.descricao,
        valorCentavos: caixaMovimento.valorCentavos,
      })
      .from(caixaMovimento)
      .where(
        and(
          eq(caixaMovimento.userId, userId),
          eq(caixaMovimento.tipo, "saida"),
          isNull(caixaMovimento.origem),
          gte(caixaMovimento.data, inicio),
          lt(caixaMovimento.data, fim),
        ),
      );
    // Nome do cartão inteiro, ou a primeira palavra do banco ("Bradesco Pessoa Física" → "bradesco").
    const nomeCartao = normalizar(cartao.nome);
    const banco = cartao.banco
      ? normalizar(cartao.banco).split(/[^a-z0-9]+/)[0]
      : null;
    const doCartao = candidatos.filter((c) => {
      const d = normalizar(c.descricao);
      const palavras = new Set(d.split(/[^a-z0-9]+/));
      return (
        palavras.has("fatura") &&
        (d.includes(nomeCartao) || (!!banco && palavras.has(banco)))
      );
    });
    if (doCartao.length === 1) existente = doCartao[0];
  }

  if (existente) {
    await db
      .update(caixaMovimento)
      .set({ valorCentavos, origem })
      .where(
        and(
          eq(caixaMovimento.id, existente.id),
          eq(caixaMovimento.userId, userId),
        ),
      );
    return {
      acao: "atualizado" as const,
      anterior: existente.valorCentavos / 100,
      valor: fatura.valor,
      mes: fatura.vencimento.slice(0, 7),
    };
  }
  await db.insert(caixaMovimento).values({
    userId,
    data: fatura.vencimento,
    descricao: descricaoFatura(cartao),
    tipo: "saida",
    valorCentavos,
    competencia: `${fatura.vencimento.slice(0, 7)}-01`,
    origem,
  });
  return {
    acao: "adicionado" as const,
    anterior: null,
    valor: fatura.valor,
    mes: fatura.vencimento.slice(0, 7),
  };
}
