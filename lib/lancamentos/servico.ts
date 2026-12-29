import "server-only";

import { randomUUID } from "node:crypto";
import { and, eq, gte, inArray, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  categoria,
  FORMAS_PAGAMENTO,
  lancamento,
  lancamentoExterno,
  lancamentoFatura,
  lancamentoTag,
  tag,
} from "@/lib/db/schema";
import { categoriaDoUsuario } from "@/lib/categorias/guard";
import {
  competenciaDe,
  deslocamentoCompetencia,
  somarMesesISO,
} from "@/lib/datas";
import { deslocarFaturas, faturaSugerida, mesDaFatura } from "@/lib/faturas/ciclo";
import { ciclosDosCartoes } from "@/lib/faturas/despezzas";
import { faturasDoLancamento, gravarFaturas } from "@/lib/faturas/vinculo";
import { ErroDeUsuario } from "@/lib/resultado";
import { listarOrigensDosLancamentos } from "./queries";
import {
  normalizarTags,
  TAG_MAX_CARACTERES,
  TAGS_POR_LANCAMENTO,
  type LancamentoInput,
} from "./tipos";
import { agendarAvisoMetas } from "@/lib/notificacoes/metas";

const schema = z
  .object({
    id: z.number().int().positive().optional(),
    descricao: z.string().trim().min(1, "Informe a descrição").max(200),
    categoriaId: z.number().int().positive("Escolha a categoria"),
    valor: z
      .number()
      .finite()
      .positive("O valor deve ser maior que zero")
      .max(100_000_000),
    data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida"),
    competencia: z.string().regex(/^\d{4}-\d{2}$/, "Competência inválida"),
    recorrente: z.boolean(),
    meses: z.number().int().min(2).max(120).optional(),
    pago: z.boolean(),
    observacao: z.string().trim().max(2000).optional(),
    aplicarNaSerie: z.boolean().optional(),
    semEfeito: z.boolean().optional(),
    formaPagamento: z.enum(FORMAS_PAGAMENTO).optional(),
    // Id da conta ou do cartão no Despezzas (UUID).
    origemId: z
      .string()
      .regex(/^[0-9a-f-]{36}$/i, "Conta ou cartão inválido")
      .nullable()
      .optional(),
    faturas: z
      .array(z.string().regex(/^\d{4}-\d{2}$/, "Fatura inválida"))
      .max(48, "Escolha no máximo 48 faturas")
      .nullable()
      .optional(),
    tags: z
      .array(z.string())
      .max(50)
      .transform(normalizarTags)
      .refine(
        (t) => t.length <= TAGS_POR_LANCAMENTO,
        `Use no máximo ${TAGS_POR_LANCAMENTO} tags`,
      )
      .optional(),
  })
  .refine(
    (d) => Math.abs(deslocamentoCompetencia(d.data, d.competencia)) <= 12,
    {
      message: "A competência deve estar a no máximo 12 meses da data",
    },
  );

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Substitui as tags dos lançamentos (criando as que ainda não existem). */
async function definirTags(
  tx: Tx,
  userId: string,
  lancamentoIds: number[],
  nomes: string[],
) {
  if (!lancamentoIds.length) return;
  await tx
    .delete(lancamentoTag)
    .where(inArray(lancamentoTag.lancamentoId, lancamentoIds));
  await ligarTags(tx, userId, lancamentoIds, nomes);
  await limparTagsSemUso(tx, userId);
}

/** Liga as tags aos lançamentos, criando as que faltam (mantém as que já tinham). */
async function ligarTags(tx: Tx, userId: string, lancamentoIds: number[], nomes: string[]) {
  if (!lancamentoIds.length || !nomes.length) return;
  // Grafia já existente prevalece: o índice único ignora maiúsculas e acentos.
  await tx
    .insert(tag)
    .values(nomes.map((nome) => ({ userId, nome })))
    .onDuplicateKeyUpdate({ set: { id: sql`id` } });
  const tags = await tx
    .select({ id: tag.id })
    .from(tag)
    .where(and(eq(tag.userId, userId), inArray(tag.nome, nomes)));
  await tx
    .insert(lancamentoTag)
    .values(lancamentoIds.flatMap((lancamentoId) => tags.map((t) => ({ lancamentoId, tagId: t.id }))))
    .onDuplicateKeyUpdate({ set: { id: sql`${lancamentoTag.id}` } });
}

/** Remove tags que não estão em nenhum lançamento (somem das sugestões e do filtro). */
async function limparTagsSemUso(tx: Tx | typeof db, userId: string) {
  await tx
    .delete(tag)
    .where(
      and(
        eq(tag.userId, userId),
        sql`not exists (select 1 from ${lancamentoTag} where ${lancamentoTag.tagId} = ${tag.id})`,
      ),
    );
}

async function lancamentoDoUsuario(userId: string, id: number) {
  const [l] = await db
    .select()
    .from(lancamento)
    .where(and(eq(lancamento.id, id), eq(lancamento.userId, userId)));
  if (!l) throw new ErroDeUsuario("Lançamento não encontrado");
  return l;
}

/**
 * Fatura (YYYY-MM) de uma compra no cartão sem fatura informada: numa compra nova,
 * a sugerida (o ciclo da data, nunca antes da fatura aberta); num lançamento que já
 * existia, a do ciclo da data. Sem o ciclo do cartão, null.
 */
async function faturaPadrao(userId: string, cartaoId: string, data: string, nova: boolean) {
  const c = (await ciclosDosCartoes(userId).catch(() => null))?.get(cartaoId);
  if (!c) return null;
  return nova ? faturaSugerida(data, c) : mesDaFatura(data, c.ciclo);
}

export async function salvarLancamento(userId: string, input: LancamentoInput) {
  // Depois da resposta: avisa pelo WhatsApp se alguma meta estourou.
  agendarAvisoMetas(userId);
  const d = schema.parse(input);
  const cat = await categoriaDoUsuario(userId, d.categoriaId);
  const valorCentavos = Math.round(d.valor * 100);
  const observacao = d.observacao || null;
  // Distância (em meses) entre a data e a competência; repetida nas parcelas da série.
  const deslocamento = deslocamentoCompetencia(d.data, d.competencia);
  const competencia = `${d.competencia}-01`;

  const atual = d.id ? await lancamentoDoUsuario(userId, d.id) : null;
  // Faturas só nas compras no cartão: as informadas; na edição sem elas, as que já
  // tinha (se o cartão é o mesmo); senão a do ciclo do cartão.
  const forma = d.formaPagamento ?? atual?.formaPagamento ?? "a_vista";
  const cartaoId = forma === "cartao" ? (d.origemId === undefined ? (atual?.origemId ?? null) : d.origemId) : null;
  let faturas: string[] = [];
  if (cartaoId) {
    const anteriores = atual && atual.origemId === cartaoId ? await faturasDoLancamento(db, atual.id) : [];
    if (d.faturas !== undefined) faturas = d.faturas ?? [];
    else if (anteriores.length) faturas = anteriores;
    else {
      const padrao = await faturaPadrao(userId, cartaoId, d.data, !atual);
      faturas = padrao ? [padrao] : [];
    }
  }
  await db.transaction(async (tx) => {
    if (atual) {
      // Campos desta parcela.
      await tx
        .update(lancamento)
        .set({
          descricao: d.descricao,
          categoriaId: cat.id,
          valorCentavos,
          data: d.data,
          competencia,
          pago: d.pago,
          semEfeito: d.semEfeito ?? atual.semEfeito,
          formaPagamento: d.formaPagamento ?? atual.formaPagamento,
          origemId: d.origemId === undefined ? atual.origemId : d.origemId,
          observacao,
        })
        .where(eq(lancamento.id, atual.id));
      await gravarFaturas(tx, [{ lancamentoId: atual.id, faturas, valorCentavos }]);
      // Campos compartilhados nas próximas parcelas da série (datas e status ficam como estão;
      // a competência guarda a mesma distância da data de cada parcela).
      let ids = [atual.id];
      if (d.aplicarNaSerie && atual.serieId && atual.parcela) {
        const daSerie = and(
          eq(lancamento.userId, cat.userId),
          eq(lancamento.serieId, atual.serieId),
          gte(lancamento.parcela, atual.parcela),
        );
        await tx
          .update(lancamento)
          .set({
            descricao: d.descricao,
            categoriaId: cat.id,
            valorCentavos,
            observacao,
            semEfeito: d.semEfeito ?? atual.semEfeito,
            formaPagamento: d.formaPagamento ?? atual.formaPagamento,
            origemId: d.origemId === undefined ? atual.origemId : d.origemId,
            competencia: sql`date_add(date_format(${lancamento.data}, '%Y-%m-01'), interval ${deslocamento} month)`,
          })
          .where(daSerie);
        const serie = await tx.select({ id: lancamento.id, parcela: lancamento.parcela }).from(lancamento).where(daSerie);
        ids = serie.map((l) => l.id);
        // Cada parcela seguinte nas faturas dos meses seguintes às desta.
        await gravarFaturas(
          tx,
          serie
            .filter((l) => l.id !== atual.id)
            .map((l) => ({
              lancamentoId: l.id,
              faturas: deslocarFaturas(faturas, (l.parcela ?? atual.parcela!) - atual.parcela!),
              valorCentavos,
            })),
        );
      }
      if (d.tags) await definirTags(tx, userId, ids, d.tags);
    } else if (d.recorrente) {
      const total = d.meses ?? 12;
      const serieId = randomUUID();
      await tx.insert(lancamento).values(
        Array.from({ length: total }, (_, i) => ({
          userId: cat.userId,
          categoriaId: cat.id,
          descricao: d.descricao,
          valorCentavos,
          data: somarMesesISO(d.data, i),
          competencia: `${competenciaDe(d.data, i + deslocamento)}-01`,
          recorrente: true,
          serieId,
          parcela: i + 1,
          totalParcelas: total,
          pago: i === 0 ? d.pago : false, // "já pago" vale só para a primeira parcela
          semEfeito: d.semEfeito ?? false,
          formaPagamento: d.formaPagamento ?? "a_vista",
          origemId: d.origemId ?? null,
          observacao,
        })),
      );
      const ids = await tx
        .select({ id: lancamento.id, parcela: lancamento.parcela })
        .from(lancamento)
        .where(
          and(
            eq(lancamento.userId, cat.userId),
            eq(lancamento.serieId, serieId),
          ),
        );
      await definirTags(
        tx,
        userId,
        ids.map((l) => l.id),
        d.tags ?? [],
      );
      // Cada parcela nas faturas dos meses seguintes às da primeira.
      await gravarFaturas(
        tx,
        ids.map((l) => ({
          lancamentoId: l.id,
          faturas: deslocarFaturas(faturas, (l.parcela ?? 1) - 1),
          valorCentavos,
        })),
      );
    } else {
      const [{ id }] = await tx
        .insert(lancamento)
        .values({
          userId: cat.userId,
          categoriaId: cat.id,
          descricao: d.descricao,
          valorCentavos,
          data: d.data,
          competencia,
          pago: d.pago,
          semEfeito: d.semEfeito ?? false,
          formaPagamento: d.formaPagamento ?? "a_vista",
          origemId: d.origemId ?? null,
          observacao,
        })
        .$returningId();
      await definirTags(tx, userId, [id], d.tags ?? []);
      await gravarFaturas(tx, [{ lancamentoId: id, faturas, valorCentavos }]);
    }
  });
}

export async function alternarPago(userId: string, id: number, pago: boolean) {
  const l = await lancamentoDoUsuario(userId, id);
  await db
    .update(lancamento)
    .set({ pago: z.boolean().parse(pago) })
    .where(eq(lancamento.id, l.id));
}

/** Exclui um lançamento; com `proximos`, também as parcelas seguintes da mesma série. */
export async function excluirLancamento(
  userId: string,
  id: number,
  escopo: "este" | "proximos" = "este",
) {
  const l = await lancamentoDoUsuario(userId, id);
  if (escopo === "proximos" && l.serieId && l.parcela) {
    await db
      .delete(lancamento)
      .where(
        and(
          eq(lancamento.userId, l.userId),
          eq(lancamento.serieId, l.serieId),
          gte(lancamento.parcela, l.parcela),
        ),
      );
  } else {
    await db.delete(lancamento).where(eq(lancamento.id, l.id));
  }
  await limparTagsSemUso(db, userId); // as ligações caem em cascata
}

/**
 * Troca a categoria de vários lançamentos de uma vez (só os escolhidos, sem
 * estender à série). A nova categoria precisa ser do mesmo tipo dos lançamentos.
 */
export async function alterarCategoriaEmLote(userId: string, ids: number[], categoriaId: number) {
  // Depois da resposta: avisa pelo WhatsApp se alguma meta estourou.
  agendarAvisoMetas(userId);
  const lista = z.array(z.number().int().positive()).min(1, "Selecione ao menos um lançamento").max(5000).parse(ids);
  const cat = await categoriaDoUsuario(userId, categoriaId);
  const doUsuario = and(eq(lancamento.userId, userId), inArray(lancamento.id, lista));
  const [{ outroTipo }] = await db
    .select({ outroTipo: sql<number>`count(*)` })
    .from(lancamento)
    .innerJoin(categoria, eq(categoria.id, lancamento.categoriaId))
    .where(and(doUsuario, ne(categoria.tipo, cat.tipo)));
  if (Number(outroTipo) > 0)
    throw new ErroDeUsuario(
      `A categoria escolhida é de ${cat.tipo === "receita" ? "receita" : "despesa"}; selecione só lançamentos desse tipo`,
    );
  const [r] = await db.update(lancamento).set({ categoriaId: cat.id }).where(doUsuario);
  return { alterados: r.affectedRows };
}

/**
 * Liga vários lançamentos à mesma conta ou cartão do Despezzas (null = desfaz o vínculo).
 * A forma de pagamento acompanha: cartão de crédito → cartão; conta → à vista.
 */
export async function definirOrigemEmLote(userId: string, ids: number[], origemId: string | null) {
  const lista = z.array(z.number().int().positive()).min(1, "Selecione ao menos um lançamento").max(5000).parse(ids);
  const id = z.string().regex(/^[0-9a-f-]{36}$/i, "Conta ou cartão inválido").nullable().parse(origemId);
  const doUsuario = and(eq(lancamento.userId, userId), inArray(lancamento.id, lista));
  // Sem cartão, sem faturas.
  const semFaturas = async (tx: Tx) => {
    const meus = await tx.select({ id: lancamento.id }).from(lancamento).where(doUsuario);
    if (meus.length)
      await tx.delete(lancamentoFatura).where(inArray(lancamentoFatura.lancamentoId, meus.map((l) => l.id)));
  };
  if (!id) {
    const [r] = await db.transaction(async (tx) => {
      await semFaturas(tx);
      return tx.update(lancamento).set({ origemId: null }).where(doUsuario);
    });
    return { alterados: r.affectedRows, origem: null };
  }
  const origem = (await listarOrigensDosLancamentos(userId)).find((o) => o.id === id);
  if (!origem) throw new ErroDeUsuario("Conta ou cartão não encontrado no Despezzas");
  if (origem.tipo !== "cartao") {
    const [r] = await db.transaction(async (tx) => {
      await semFaturas(tx);
      return tx.update(lancamento).set({ origemId: id, formaPagamento: "a_vista" }).where(doUsuario);
    });
    return { alterados: r.affectedRows, origem };
  }
  // No cartão, cada um vai para a fatura do ciclo da sua data (os que já estavam
  // neste cartão ficam nas faturas que tinham).
  const linhas = await db
    .select({ id: lancamento.id, data: lancamento.data, origemId: lancamento.origemId, valorCentavos: lancamento.valorCentavos })
    .from(lancamento)
    .where(doUsuario);
  const mudam = linhas.filter((l) => l.origemId !== id);
  await db.transaction(async (tx) => {
    await tx.update(lancamento).set({ origemId: id, formaPagamento: "cartao" }).where(doUsuario);
    await gravarFaturas(
      tx,
      mudam.map((l) => ({
        lancamentoId: l.id,
        faturas: origem.ciclo ? [mesDaFatura(l.data, origem.ciclo)] : null,
        valorCentavos: l.valorCentavos,
      })),
    );
  });
  return { alterados: linhas.length, origem };
}

/**
 * Adiciona e/ou remove tags de vários lançamentos, sem mexer nas demais tags deles.
 */
export async function alterarTagsEmLote(
  userId: string,
  ids: number[],
  alteracao: { adicionar?: string[]; remover?: string[] },
) {
  const lista = z.array(z.number().int().positive()).min(1, "Selecione ao menos um lançamento").max(5000).parse(ids);
  const nomes = z.array(z.string().max(TAG_MAX_CARACTERES * 2)).max(TAGS_POR_LANCAMENTO).transform(normalizarTags);
  const adicionar = nomes.parse(alteracao.adicionar ?? []);
  const remover = nomes.parse(alteracao.remover ?? []);
  if (!adicionar.length && !remover.length) throw new ErroDeUsuario("Informe a tag");

  // Só lançamentos do usuário.
  const meus = (
    await db
      .select({ id: lancamento.id })
      .from(lancamento)
      .where(and(eq(lancamento.userId, userId), inArray(lancamento.id, lista)))
  ).map((l) => l.id);
  if (!meus.length) throw new ErroDeUsuario("Lançamentos não encontrados");

  await db.transaction(async (tx) => {
    if (remover.length) {
      const tagsRemover = tx
        .select({ id: tag.id })
        .from(tag)
        .where(and(eq(tag.userId, userId), inArray(tag.nome, remover)));
      await tx
        .delete(lancamentoTag)
        .where(and(inArray(lancamentoTag.lancamentoId, meus), inArray(lancamentoTag.tagId, tagsRemover)));
    }
    await ligarTags(tx, userId, meus, adicionar);
    const [excedente] = await tx
      .select({ n: sql<number>`count(*)` })
      .from(lancamentoTag)
      .where(inArray(lancamentoTag.lancamentoId, meus))
      .groupBy(lancamentoTag.lancamentoId)
      .having(sql`count(*) > ${TAGS_POR_LANCAMENTO}`)
      .limit(1);
    if (excedente)
      throw new ErroDeUsuario(`Algum lançamento ficaria com mais de ${TAGS_POR_LANCAMENTO} tags`);
    await limparTagsSemUso(tx, userId);
  });
  return { alterados: meus.length };
}

/** Exclui vários lançamentos (só os escolhidos; parcelas não selecionadas da série ficam). */
export async function excluirEmLote(userId: string, ids: number[]) {
  const lista = z.array(z.number().int().positive()).min(1, "Selecione ao menos um lançamento").max(5000).parse(ids);
  const [r] = await db
    .delete(lancamento)
    .where(and(eq(lancamento.userId, userId), inArray(lancamento.id, lista)));
  await limparTagsSemUso(db, userId); // as ligações caem em cascata
  return { excluidos: r.affectedRows };
}

/** Marca (ou desmarca) vários lançamentos como sem efeito: continuam na lista, fora dos totais. */
export async function definirSemEfeitoEmLote(userId: string, ids: number[], semEfeito: boolean) {
  // Depois da resposta: avisa pelo WhatsApp se alguma meta estourou.
  agendarAvisoMetas(userId);
  const lista = z.array(z.number().int().positive()).min(1, "Selecione ao menos um lançamento").max(5000).parse(ids);
  const [r] = await db
    .update(lancamento)
    .set({ semEfeito: z.boolean().parse(semEfeito) })
    .where(and(eq(lancamento.userId, userId), inArray(lancamento.id, lista)));
  return { alterados: r.affectedRows };
}

const OBSERVACAO_MAX = 2000;

/**
 * Unifica lançamentos duplicados: fica o `principalId`, com os dados dele; os demais
 * são excluídos. As tags e observações dos excluídos passam para o principal, e as
 * chaves de importação deles também, para a importação não trazê-los de novo.
 */
export async function unificarLancamentos(userId: string, principalId: number, ids: number[]) {
  // Depois da resposta: avisa pelo WhatsApp se alguma meta estourou.
  agendarAvisoMetas(userId);
  const principal = z.number().int().positive().parse(principalId);
  const lista = [
    ...new Set([principal, ...z.array(z.number().int().positive()).max(50).parse(ids)]),
  ];
  if (lista.length < 2) throw new ErroDeUsuario("Selecione ao menos dois lançamentos");

  const linhas = await db
    .select({
      id: lancamento.id,
      tipo: categoria.tipo,
      observacao: lancamento.observacao,
      externoId: lancamento.externoId,
    })
    .from(lancamento)
    .innerJoin(categoria, eq(categoria.id, lancamento.categoriaId))
    .where(and(eq(lancamento.userId, userId), inArray(lancamento.id, lista)));
  const fica = linhas.find((l) => l.id === principal);
  if (!fica || linhas.length !== lista.length) throw new ErroDeUsuario("Lançamentos não encontrados");
  if (linhas.some((l) => l.tipo !== fica.tipo))
    throw new ErroDeUsuario("Só dá para unificar lançamentos do mesmo tipo (receita ou despesa)");
  const saem = linhas.filter((l) => l.id !== principal);
  const idsSaem = saem.map((l) => l.id);

  await db.transaction(async (tx) => {
    // Chaves de importação dos que saem (próprias e as que eles já tinham absorvido).
    const absorvidas = await tx
      .select({ externoId: lancamentoExterno.externoId })
      .from(lancamentoExterno)
      .where(and(eq(lancamentoExterno.userId, userId), inArray(lancamentoExterno.lancamentoId, idsSaem)));
    const chaves = [
      ...saem.flatMap((l) => (l.externoId ? [l.externoId] : [])),
      ...absorvidas.map((a) => a.externoId),
    ];

    // Tags dos que saem passam para o principal.
    const tagsSaem = await tx
      .selectDistinct({ tagId: lancamentoTag.tagId })
      .from(lancamentoTag)
      .where(inArray(lancamentoTag.lancamentoId, idsSaem));
    if (tagsSaem.length)
      await tx
        .insert(lancamentoTag)
        .values(tagsSaem.map((t) => ({ lancamentoId: principal, tagId: t.tagId })))
        .onDuplicateKeyUpdate({ set: { id: sql`${lancamentoTag.id}` } });
    const [{ n }] = await tx
      .select({ n: sql<number>`count(*)` })
      .from(lancamentoTag)
      .where(eq(lancamentoTag.lancamentoId, principal));
    if (Number(n) > TAGS_POR_LANCAMENTO)
      throw new ErroDeUsuario(
        `O lançamento unificado ficaria com ${n} tags; o máximo é ${TAGS_POR_LANCAMENTO}. Remova algumas antes.`,
      );

    // Observações diferentes são acrescentadas à do principal.
    const observacoes: string[] = [];
    for (const o of [fica.observacao, ...saem.map((l) => l.observacao)]) {
      const t = o?.trim();
      if (t && !observacoes.some((x) => x.includes(t))) observacoes.push(t);
    }

    // Exclui antes de mover as chaves: externo_id é único por usuário.
    await tx.delete(lancamento).where(and(eq(lancamento.userId, userId), inArray(lancamento.id, idsSaem)));

    const externoId = fica.externoId ?? chaves.shift() ?? null;
    await tx
      .update(lancamento)
      .set({
        externoId,
        observacao: observacoes.length ? observacoes.join("\n\n").slice(0, OBSERVACAO_MAX) : null,
      })
      .where(eq(lancamento.id, principal));
    if (chaves.length)
      await tx
        .insert(lancamentoExterno)
        .values(chaves.map((externoId) => ({ userId, lancamentoId: principal, externoId })))
        .onDuplicateKeyUpdate({ set: { lancamentoId: principal } });
    await limparTagsSemUso(tx, userId);
  });
  return { removidos: idsSaem.length };
}
