import "server-only";

import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { categoria, lancamento } from "../db/schema";
import { buscarTransacoes, mensagemErroDespezzas } from "../despezzas";
import { somarDiasISO } from "../datas";
import {
  faturasSeguidas,
  mesDaFatura,
  somarMesesFatura,
} from "../faturas/ciclo";
import { gravarFaturas } from "../faturas/vinculo";
import { ciclosDosCartoes, faturasDoBanco } from "../faturas/despezzas";
import { ErroDeUsuario } from "../erros";
import { chavesJaImportadas } from "./chaves";
import { chavesRelacionadas, montarItens } from "./despezzas";
import type { CandidatoConciliacao } from "./tipos";
import { janelaConciliacao } from "../configuracoes/preferencias";

const diasEntre = (de: string, ate: string) =>
  Math.round(
    (Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) /
      86_400_000,
  );

async function lancamentoManual(userId: string, id: number) {
  const [l] = await db
    .select({
      id: lancamento.id,
      data: lancamento.data,
      valorCentavos: lancamento.valorCentavos,
      tipo: categoria.tipo,
      externoId: lancamento.externoId,
      pago: lancamento.pago,
    })
    .from(lancamento)
    .innerJoin(categoria, eq(categoria.id, lancamento.categoriaId))
    .where(and(eq(lancamento.id, id), eq(lancamento.userId, userId)));
  if (!l) throw new ErroDeUsuario("Lançamento não encontrado");
  if (l.externoId)
    throw new ErroDeUsuario("Este lançamento já está vinculado ao Despezzas.");
  return l;
}

/**
 * Itens do Despezzas com o mesmo tipo e valor do lançamento, até o intervalo de
 * dias das preferências do usuário antes ou depois, que ainda não estão no app.
 * Compras parceladas também valem pelo total, na data da compra.
 */
export async function candidatosConciliacao(
  userId: string,
  lancamentoId: number,
): Promise<CandidatoConciliacao[]> {
  const [l, janela] = await Promise.all([
    lancamentoManual(userId, lancamentoId),
    janelaConciliacao(userId),
  ]);
  const itens = await buscarTransacoes(userId, {
    de: somarDiasISO(l.data, -janela),
    ate: somarDiasISO(l.data, janela),
  })
    .then((t) => montarItens(userId, t))
    .catch((e) => {
      throw new ErroDeUsuario(mensagemErroDespezzas(e));
    });
  const ja = await chavesJaImportadas(
    userId,
    itens.flatMap(chavesRelacionadas),
  );
  const perto = (data: string) =>
    Math.abs(diasEntre(l.data, data)) <= janela;

  const candidatos = new Map<string, CandidatoConciliacao>();
  for (const i of itens) {
    if (i.tipo !== l.tipo || i.natureza === "saldo_anterior") continue;
    // Parte desta compra já está no app: vincular duplicaria o valor.
    if (chavesRelacionadas(i).some((c) => ja.has(c))) continue;
    const base = {
      titulo: i.titulo,
      descricao: i.descricao,
      origem: i.origem,
      origemId: i.origemId,
      formaPagamento: i.formaPagamento,
      pago: i.pago,
    };
    if (Math.round(i.valor * 100) === l.valorCentavos && perto(i.data))
      candidatos.set(i.chave, {
        ...base,
        chave: i.chave,
        data: i.data,
        valor: i.valor,
        parcela: i.parcela,
        aVista: false,
        dias: diasEntre(l.data, i.data),
      });
    const c = i.compra;
    if (c && Math.round(c.valor * 100) === l.valorCentavos && perto(c.data))
      candidatos.set(c.chave, {
        ...base,
        titulo: c.titulo,
        chave: c.chave,
        data: c.data,
        valor: c.valor,
        parcela: `${c.parcelas}x`,
        aVista: true,
        parcelaDespezzas: {
          chave: i.chave,
          data: i.data,
          numero: Number(i.parcela?.split("/")[0]) || 1,
        },
        dias: diasEntre(l.data, c.data),
      });
  }
  return [...candidatos.values()].sort(
    (a, b) =>
      Math.abs(a.dias) - Math.abs(b.dias) || a.data.localeCompare(b.data),
  );
}

export const entradaConciliacao = z.object({
  lancamentoId: z.number().int().positive(),
  chave: z.string().min(1).max(120),
});

/**
 * Vincula o lançamento manual ao item do Despezzas: ele passa a contar como
 * importado (a importação não traz o item de novo). Descrição, categoria, data e
 * competência continuam as do lançamento; se o Despezzas diz que foi pago, marca pago,
 * e a forma de pagamento e a conta ou o cartão passam a ser os do Despezzas.
 */
export async function conciliarLancamento(
  userId: string,
  input: z.input<typeof entradaConciliacao>,
) {
  const d = entradaConciliacao.parse(input);
  // Confere de novo no Despezzas: o cliente só diz qual item escolheu.
  const item = (await candidatosConciliacao(userId, d.lancamentoId)).find(
    (c) => c.chave === d.chave,
  );
  if (!item)
    throw new ErroDeUsuario(
      "Esse item do Despezzas não serve mais para conciliar. Abra a conciliação de novo.",
    );
  // No cartão, a fatura é a em que o banco pôs a compra ou, sem ela, a do ciclo na
  // data do item do Despezzas. Compra parcelada inteira (à vista): as faturas das
  // parcelas a partir dessa, com o valor dividido entre elas.
  const ciclo =
    item.formaPagamento === "cartao" && item.origemId
      ? (await ciclosDosCartoes(userId).catch(() => null))?.get(item.origemId)
      : undefined;
  // Na compra inteira, procura uma parcela conhecida e volta até a 1ª.
  const ref = item.parcelaDespezzas ?? {
    chave: item.chave,
    data: item.data,
    numero: 1,
  };
  const estimada = ciclo && mesDaFatura(ref.data, ciclo.ciclo);
  const daRef =
    estimada &&
    ((
      await faturasDoBanco(userId, [
        { chave: ref.chave, cartaoId: item.origemId!, mes: estimada },
      ])
    ).get(ref.chave) ??
      estimada);
  const fatura = daRef && somarMesesFatura(daRef, -(ref.numero - 1));
  const faturas = fatura
    ? faturasSeguidas(
        fatura,
        item.aVista ? parseInt(item.parcela ?? "1") || 1 : 1,
      )
    : null;
  const r = await db.transaction(async (tx) => {
    const [r] = await tx
      .update(lancamento)
      .set({
        externoId: item.chave,
        conciliado: true,
        // O Despezzas sabe se foi no cartão ou na conta, e qual.
        formaPagamento: item.formaPagamento,
        ...(item.origemId ? { origemId: item.origemId } : {}),
        ...(item.pago ? { pago: true } : {}),
      })
      .where(
        and(
          eq(lancamento.id, d.lancamentoId),
          eq(lancamento.userId, userId),
          isNull(lancamento.externoId),
        ),
      );
    if (r.affectedRows && (item.formaPagamento !== "cartao" || faturas))
      await gravarFaturas(tx, [
        {
          lancamentoId: d.lancamentoId,
          faturas,
          valorCentavos: Math.round(item.valor * 100),
        },
      ]);
    return r;
  });
  if (!r.affectedRows) throw new ErroDeUsuario("Lançamento não encontrado");
  return item;
}

/**
 * Desfaz a conciliação: o lançamento volta a ser manual e o item do Despezzas
 * volta a aparecer na importação. Só vale para lançamentos conciliados (não para
 * os importados). A marcação de pago fica como está.
 */
export async function desfazerConciliacao(
  userId: string,
  lancamentoId: number,
) {
  const id = z.number().int().positive().parse(lancamentoId);
  const [r] = await db
    .update(lancamento)
    .set({ externoId: null, conciliado: false })
    .where(
      and(
        eq(lancamento.id, id),
        eq(lancamento.userId, userId),
        eq(lancamento.conciliado, true),
      ),
    );
  if (!r.affectedRows)
    throw new ErroDeUsuario("Este lançamento não está conciliado.");
}
