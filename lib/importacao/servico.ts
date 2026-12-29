import "server-only";

import { and, eq, inArray, isNull, sql } from "drizzle-orm";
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
import {
  faturasSeguidas,
  mesDaFatura,
  somarMesesFatura,
} from "@/lib/faturas/ciclo";
import { gravarFaturas } from "@/lib/faturas/vinculo";
import { ciclosDosCartoes, faturasDoBanco } from "@/lib/faturas/despezzas";
import { formatarBRL } from "@/lib/format";
import { ErroDeUsuario } from "@/lib/resultado";
import { assinaturasDosItens } from "./assinaturas";
import { chavesJaImportadas } from "./chaves";
import { montarItens } from "./despezzas";
import { ORIGEM_REGEX } from "./tipos";
import { agendarAvisoMetas } from "@/lib/notificacoes/metas";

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
  // Depois da resposta: avisa pelo WhatsApp se alguma meta estourou.
  agendarAvisoMetas(userId);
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

  // Cobranças de assinatura: vinculadas a ela, na competência do vencimento (a
  // não ser que o usuário tenha escolhido outra que não a do mês da data).
  const deAssinatura = await assinaturasDosItens(
    userId,
    linhas.filter((l) => !l.compra).map((l) => l.item),
  );

  // Parcelas da mesma compra marcadas à vista viram um único lançamento.
  const valores = new Map<string, typeof lancamento.$inferInsert>();
  // Chaves (externoId) dos que também vão para o fluxo de caixa.
  const paraCaixa = new Set<string>();
  // Compras no cartão, para achar as faturas: a chave de uma transação do Despezzas
  // (a parcela escolhida, na compra à vista), em que parcela ela está e quantas são.
  const doCartao = new Map<
    string,
    {
      cartaoId: string;
      data: string;
      chave: string;
      parcela: number;
      parcelas: number;
    }
  >();
  for (const { item, cat, compra, competencia, noCaixa } of linhas) {
    const daAssinatura = compra ? undefined : deAssinatura.get(item.chave);
    const competenciaFinal =
      daAssinatura && competencia === `${competenciaDe(item.data)}-01`
        ? `${daAssinatura.competencia}-01`
        : competencia;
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
    if (item.formaPagamento === "cartao" && item.origemId)
      doCartao.set(dados.externoId, {
        cartaoId: item.origemId,
        data: item.data,
        chave: item.chave,
        // "3/10" → 3ª parcela; à vista, a compra se espalha pelas faturas das parcelas.
        parcela: compra ? Number(item.parcela?.split("/")[0]) || 1 : 1,
        parcelas: compra ? compra.parcelas : 1,
      });
    valores.set(dados.externoId, {
      userId,
      categoriaId: cat.id,
      pago: item.pago,
      formaPagamento: item.formaPagamento,
      origemId: item.origemId,
      competencia: competenciaFinal,
      assinaturaId: daAssinatura?.assinaturaId ?? null,
      ...dados,
    });
  }

  // Já importados (inclusive os unificados a outro lançamento) não entram de novo.
  for (const chave of await chavesJaImportadas(userId, [...valores.keys()]))
    valores.delete(chave);

  // A assinatura já lançada naquele mês pelo "Lançar nos lançamentos" (sem
  // vínculo com o Despezzas) é completada com a cobrança, em vez de duplicar.
  const completar = new Map<string, number>(); // externoId → lançamento
  const comAssinatura = [...valores].filter(([, v]) => v.assinaturaId);
  if (comAssinatura.length) {
    const lancadas = await db
      .select({
        id: lancamento.id,
        assinaturaId: lancamento.assinaturaId,
        competencia: lancamento.competencia,
      })
      .from(lancamento)
      .where(
        and(
          eq(lancamento.userId, userId),
          isNull(lancamento.externoId),
          inArray(
            lancamento.assinaturaId,
            comAssinatura.map(([, v]) => v.assinaturaId!),
          ),
        ),
      );
    const usadas = new Set<number>();
    for (const [chave, v] of comAssinatura) {
      const l = lancadas.find(
        (x) =>
          !usadas.has(x.id) &&
          x.assinaturaId === v.assinaturaId &&
          x.competencia === v.competencia,
      );
      if (l) {
        usadas.add(l.id);
        completar.set(chave, l.id);
      }
    }
  }

  // Compras no cartão: a fatura em que o banco pôs a transação (o banco às vezes
  // lança depois do fechamento na fatura que fechou), ou a do ciclo da data. Na
  // compra à vista, as faturas das parcelas, a partir da 1ª, com o valor dividido.
  const faturasPorChave = new Map<string, string[]>();
  const noCartao = [...doCartao].filter(([chave]) => valores.has(chave));
  if (noCartao.length) {
    const ciclos = await ciclosDosCartoes(userId).catch(() => null);
    const estimadas = new Map<string, string>();
    for (const [chave, c] of noCartao) {
      const ciclo = ciclos?.get(c.cartaoId);
      if (ciclo) estimadas.set(chave, mesDaFatura(c.data, ciclo.ciclo));
    }
    const doBanco = await faturasDoBanco(
      userId,
      noCartao.flatMap(([chave, c]) =>
        estimadas.has(chave)
          ? [
              {
                chave: c.chave,
                cartaoId: c.cartaoId,
                mes: estimadas.get(chave)!,
              },
            ]
          : [],
      ),
    );
    for (const [chave, c] of noCartao) {
      const mes = doBanco.get(c.chave) ?? estimadas.get(chave);
      if (!mes) continue;
      faturasPorChave.set(
        chave,
        faturasSeguidas(somarMesesFatura(mes, -(c.parcela - 1)), c.parcelas),
      );
    }
  }

  await db.transaction(async (tx) => {
    const novos = [...valores].filter(([chave]) => !completar.has(chave));
    if (novos.length)
      await tx
        .insert(lancamento)
        .values(novos.map(([, v]) => v))
        .onDuplicateKeyUpdate({ set: { id: sql`id` } }); // já importado: mantém como está
    // Mantém a descrição da assinatura; o resto vem da cobrança do Despezzas.
    for (const [chave, id] of completar) {
      const v = valores.get(chave)!;
      await tx
        .update(lancamento)
        .set({
          externoId: v.externoId,
          conciliado: true,
          categoriaId: v.categoriaId,
          valorCentavos: v.valorCentavos,
          data: v.data,
          pago: v.pago,
          formaPagamento: v.formaPagamento,
          origemId: v.origemId,
        })
        .where(and(eq(lancamento.id, id), eq(lancamento.userId, userId)));
    }
    if (faturasPorChave.size) {
      const gravados = await tx
        .select({
          id: lancamento.id,
          chave: lancamento.externoId,
          valorCentavos: lancamento.valorCentavos,
        })
        .from(lancamento)
        .where(
          and(
            eq(lancamento.userId, userId),
            inArray(lancamento.externoId, [...faturasPorChave.keys()]),
          ),
        );
      await gravarFaturas(
        tx,
        gravados.map((n) => ({
          lancamentoId: n.id,
          faturas: faturasPorChave.get(n.chave!) ?? null,
          valorCentavos: n.valorCentavos,
        })),
      );
    }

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
  return {
    importados: valores.size - completar.size,
    /** Assinaturas já lançadas no mês completadas com a cobrança. */
    completados: completar.size,
    caixa,
  };
}
