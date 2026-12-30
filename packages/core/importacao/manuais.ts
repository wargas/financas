import "server-only";

import { and, asc, eq, gte, isNull, lte } from "drizzle-orm";
import { db } from "../db";
import { categoria, lancamento } from "../db/schema";
import { somarDiasISO } from "../datas";
import { janelaConciliacao } from "../configuracoes/preferencias";
import type { ItemImportacao, LancamentoConciliavel } from "./tipos";

const diasEntre = (de: string, ate: string) =>
  Math.round(
    (Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) /
      86_400_000,
  );

type Item = Omit<ItemImportacao, "conciliaveis">;

/**
 * Para cada item ainda não importado, os lançamentos manuais (sem vínculo com o
 * Despezzas) do mesmo tipo e valor, até o intervalo de dias das preferências do usuário.
 * Parcelas também casam pelo total da compra, na data da compra. Mesma regra da
 * conciliação pelo lançamento (`conciliacao.candidatosConciliacao`).
 */
export async function lancamentosConciliaveis(userId: string, itens: Item[]) {
  const resultado = new Map<string, LancamentoConciliavel[]>();
  const abertos = itens.filter(
    (i) => !i.jaImportado && i.natureza !== "saldo_anterior",
  );
  if (!abertos.length) return resultado;

  const datas = abertos.flatMap((i) =>
    i.compra && !i.parcelaJaImportada ? [i.data, i.compra.data] : [i.data],
  );
  datas.sort();
  const janela = await janelaConciliacao(userId);
  const manuais = await db
    .select({
      id: lancamento.id,
      descricao: lancamento.descricao,
      categoriaNome: categoria.nome,
      tipo: categoria.tipo,
      data: lancamento.data,
      valorCentavos: lancamento.valorCentavos,
      pago: lancamento.pago,
    })
    .from(lancamento)
    .innerJoin(categoria, eq(categoria.id, lancamento.categoriaId))
    .where(
      and(
        eq(lancamento.userId, userId),
        isNull(lancamento.externoId),
        gte(lancamento.data, somarDiasISO(datas[0], -janela)),
        lte(lancamento.data, somarDiasISO(datas.at(-1)!, janela)),
      ),
    )
    .orderBy(asc(lancamento.data), asc(lancamento.id));
  if (!manuais.length) return resultado;

  for (const i of abertos) {
    const alvos = [
      { chave: i.chave, data: i.data, valor: i.valor, aVista: false },
      ...(i.compra && !i.parcelaJaImportada
        ? [
            {
              chave: i.compra.chave,
              data: i.compra.data,
              valor: i.compra.valor,
              aVista: true,
            },
          ]
        : []),
    ];
    const achados = new Map<number, LancamentoConciliavel>();
    for (const a of alvos) {
      const centavos = Math.round(a.valor * 100);
      for (const m of manuais) {
        if (m.tipo !== i.tipo || m.valorCentavos !== centavos) continue;
        const dias = diasEntre(a.data, m.data);
        if (Math.abs(dias) > janela || achados.has(m.id)) continue;
        achados.set(m.id, {
          id: m.id,
          descricao: m.descricao,
          categoriaNome: m.categoriaNome,
          data: m.data,
          valor: m.valorCentavos / 100,
          pago: m.pago,
          chave: a.chave,
          aVista: a.aVista,
          dias,
        });
      }
    }
    if (achados.size)
      resultado.set(
        i.chave,
        [...achados.values()].sort(
          (a, b) => Math.abs(a.dias) - Math.abs(b.dias) || a.id - b.id,
        ),
      );
  }
  return resultado;
}
