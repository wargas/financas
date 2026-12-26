import "server-only";

import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  despezzasSemEfeito,
  lancamento,
  mapeamentoDespezzas,
} from "@/lib/db/schema";
import { adicionarLancamentosAoCaixa } from "@/lib/caixa/servico";
import { listarCategorias } from "@/lib/categorias/queries";
import { buscarTransacoes, mensagemErroDespezzas } from "@/lib/despezzas";
import { competenciaDe, deslocamentoCompetencia } from "@/lib/datas";
import { formatarBRL } from "@/lib/format";
import { ErroDeUsuario } from "@/lib/resultado";
import { chavesJaImportadas } from "./chaves";
import { montarItens } from "./despezzas";
import { ORIGEM_REGEX } from "./tipos";

const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const entradaImportacao = z.object({
  consulta: z
    .object({
      de: dia,
      ate: dia,
      busca: z.string().trim().max(100).nullable(),
      origem: z.string().regex(ORIGEM_REGEX).nullable().default(null),
    })
    .refine((c) => c.de <= c.ate, "Período inválido"),
  itens: z
    .array(
      z.object({
        chave: z.string().min(1).max(120),
        categoriaId: z.number().int().positive(),
        aVista: z.boolean().default(false),
        competencia: z
          .string()
          .regex(/^\d{4}-\d{2}$/)
          .optional(), // padrão: mês da data gravada
        /** Também lança no fluxo de caixa. */
        noCaixa: z.boolean().default(false),
      }),
    )
    .min(1, "Selecione ao menos um lançamento")
    .max(500),
});

/**
 * Marca (ou desmarca) transações do Despezzas como "sem efeito": não serão
 * importadas e ficam escondidas nas próximas consultas.
 */
export async function marcarSemEfeito(
  userId: string,
  chaves: string[],
  semEfeito: boolean,
) {
  const lista = [
    ...new Set(
      z
        .array(z.string().min(1).max(120))
        .min(1, "Selecione ao menos um lançamento")
        .max(1000)
        .parse(chaves),
    ),
  ];
  if (semEfeito) {
    await db
      .insert(despezzasSemEfeito)
      .values(lista.map((chave) => ({ userId, chave })))
      .onDuplicateKeyUpdate({ set: { chave: sql`chave` } });
  } else {
    await db
      .delete(despezzasSemEfeito)
      .where(
        and(
          eq(despezzasSemEfeito.userId, userId),
          inArray(despezzasSemEfeito.chave, lista),
        ),
      );
  }
  return { alterados: lista.length };
}

/**
 * Importa os itens escolhidos da consulta. Os dados são buscados de novo no Despezzas
 * (o cliente só informa quais itens e para qual categoria).
 */
export async function importarDoDespezzas(
  userId: string,
  input: z.input<typeof entradaImportacao>,
) {
  const { consulta, itens } = entradaImportacao.parse(input);

  const itensDespezzas = await buscarTransacoes(userId, consulta)
    .then((t) => montarItens(userId, t))
    .catch((e) => {
      throw new ErroDeUsuario(mensagemErroDespezzas(e));
    });
  const porChave = new Map(itensDespezzas.map((i) => [i.chave, i]));
  const categorias = new Map(
    (await listarCategorias(userId)).map((c) => [c.id, c]),
  );

  const linhas = itens.map(
    ({ chave, categoriaId, aVista, competencia, noCaixa }) => {
      const item = porChave.get(chave);
      if (!item)
        throw new ErroDeUsuario(
          "Um dos lançamentos não existe mais no Despezzas. Recarregue a página.",
        );
      const cat = categorias.get(categoriaId);
      if (!cat) throw new ErroDeUsuario("Categoria não encontrada.");
      if (cat.tipo !== item.tipo) {
        throw new ErroDeUsuario(
          `"${item.titulo}" é ${item.tipo}, mas a categoria "${cat.nome}" é de ${cat.tipo}.`,
        );
      }
      const compra = aVista ? item.compra : null;
      const data = compra?.data ?? item.data;
      if (
        competencia &&
        Math.abs(deslocamentoCompetencia(data, competencia)) > 12
      ) {
        throw new ErroDeUsuario(
          `"${item.titulo}": a competência deve estar a no máximo 12 meses da data.`,
        );
      }
      return {
        item,
        cat,
        compra,
        competencia: `${competencia ?? competenciaDe(data)}-01`,
        noCaixa,
      };
    },
  );

  // À vista + parcela já importada sozinha = valor em dobro.
  const chavesDasParcelas = linhas.flatMap(
    (l) => l.compra?.chavesParcelas ?? [],
  );
  const avulsas = new Set(
    linhas.filter((l) => !l.compra).map((l) => l.item.chave),
  );
  const misturada = linhas.find((l) =>
    l.compra?.chavesParcelas.some((c) => avulsas.has(c)),
  );
  if (misturada) {
    throw new ErroDeUsuario(
      `"${misturada.compra!.titulo}": marque "À vista" em todas as parcelas selecionadas ou em nenhuma.`,
    );
  }
  if (chavesDasParcelas.length) {
    const ja = await chavesJaImportadas(userId, chavesDasParcelas);
    const conflito = linhas.find((l) =>
      l.compra?.chavesParcelas.some((c) => ja.has(c)),
    );
    if (conflito) {
      throw new ErroDeUsuario(
        `"${conflito.item.titulo}" já tem parcela importada separadamente; importe-a parcela a parcela (desmarque "À vista").`,
      );
    }
  }

  // Parcelas da mesma compra marcadas à vista viram um único lançamento.
  const valores = new Map<string, typeof lancamento.$inferInsert>();
  // Chaves (externoId) dos que também vão para o fluxo de caixa.
  const paraCaixa = new Set<string>();
  for (const { item, cat, compra, competencia, noCaixa } of linhas) {
    const dados = compra
      ? {
          descricao: `${compra.titulo.slice(0, 190)} (${compra.parcelas}x)`,
          valorCentavos: Math.round(compra.valor * 100),
          data: compra.data,
          observacao: [
            `Compra parcelada em ${compra.parcelas}x de ${formatarBRL(item.valor)} no Despezzas, importada à vista na data da compra.`,
            item.descricao,
          ]
            .filter(Boolean)
            .join("\n"),
          externoId: compra.chave,
        }
      : {
          descricao: item.titulo.slice(0, 200),
          valorCentavos: Math.round(item.valor * 100),
          data: item.data,
          observacao: item.descricao,
          externoId: item.chave,
        };
    if (noCaixa) paraCaixa.add(dados.externoId);
    valores.set(dados.externoId, {
      userId,
      categoriaId: cat.id,
      pago: item.pago,
      formaPagamento: item.formaPagamento,
      origemId: item.origemId,
      competencia,
      ...dados,
    });
  }

  // Já importados (inclusive os unificados a outro lançamento) não entram de novo.
  for (const chave of await chavesJaImportadas(userId, [...valores.keys()]))
    valores.delete(chave);

  await db.transaction(async (tx) => {
    if (valores.size)
      await tx
        .insert(lancamento)
        .values([...valores.values()])
        .onDuplicateKeyUpdate({ set: { id: sql`id` } }); // já importado: mantém como está

    // Lembra o vínculo de categoria para as próximas importações.
    const vinculos = new Map<string, number>();
    for (const { item, cat } of linhas) {
      if (item.despezzasCategoriaId)
        vinculos.set(item.despezzasCategoriaId, cat.id);
    }
    if (vinculos.size) {
      await tx
        .insert(mapeamentoDespezzas)
        .values(
          [...vinculos].map(([de, para]) => ({
            userId,
            despezzasCategoriaId: de,
            categoriaId: para,
          })),
        )
        .onDuplicateKeyUpdate({
          set: { categoriaId: sql`values(categoria_id)` },
        });
    }
  });

  // No fluxo de caixa, com a data, a descrição e o valor de cada lançamento novo
  // marcado para isso (o que já estiver lá igual não é repetido).
  const chavesCaixa = [...valores.keys()].filter((k) => paraCaixa.has(k));
  let caixa: Awaited<ReturnType<typeof adicionarLancamentosAoCaixa>> | null =
    null;
  if (chavesCaixa.length) {
    const novos = await db
      .select({ id: lancamento.id })
      .from(lancamento)
      .where(
        and(
          eq(lancamento.userId, userId),
          inArray(lancamento.externoId, chavesCaixa),
        ),
      );
    if (novos.length)
      caixa = await adicionarLancamentosAoCaixa(
        userId,
        novos.map((n) => n.id),
      );
  }
  return { importados: valores.size, caixa };
}
