import "server-only";
import { and, count, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { caixaMovimento, categoria, lancamento } from "@/lib/db/schema";
import {
  deslocamentoCompetencia,
  diaValido,
  intervaloDoMes,
  lerMes,
  mesValido,
  somarMesesISO,
} from "@/lib/datas";
import { ErroDeUsuario } from "@/lib/resultado";
import type {
  AlteracaoMovimentosLote,
  FiltroCaixaPor,
  MovimentoInput,
} from "./tipos";

/** Competência guardada (YYYY-MM-01): a informada ou, sem ela, o mês da data. */
const competenciaDoMovimento = (data: string, competencia?: string | null) =>
  `${competencia ?? data.slice(0, 7)}-01`;

const centavos = (v: number) => Math.round(v * 100);

const schemaMovimento = z.object({
  id: z.number().int().positive().optional(),
  data: z.string().refine((d) => diaValido(d) !== null, "Data inválida"),
  descricao: z.string().trim().min(1, "Informe a descrição").max(200),
  tipo: z.enum(["entrada", "saida"]),
  valor: z
    .number()
    .finite()
    .positive("O valor deve ser maior que zero")
    .max(100_000_000),
  competencia: z
    .string()
    .refine((m) => mesValido(m) !== null, "Competência inválida")
    .optional(),
  pago: z.boolean().optional(),
});

export async function salvarMovimento(userId: string, input: MovimentoInput) {
  const d = schemaMovimento.parse(input);
  const valores = {
    data: d.data,
    descricao: d.descricao,
    tipo: d.tipo,
    valorCentavos: centavos(d.valor),
    competencia: competenciaDoMovimento(d.data, d.competencia),
    ...(d.pago !== undefined && { pago: d.pago }),
  };
  if (d.id) {
    const [r] = await db
      .update(caixaMovimento)
      .set(valores)
      .where(
        and(eq(caixaMovimento.id, d.id), eq(caixaMovimento.userId, userId)),
      );
    if (!r.affectedRows) throw new ErroDeUsuario("Movimentação não encontrada");
  } else {
    await db.insert(caixaMovimento).values({ userId, ...valores });
  }
}

export async function excluirMovimento(userId: string, id: number) {
  const [r] = await db
    .delete(caixaMovimento)
    .where(
      and(
        eq(caixaMovimento.id, z.number().int().positive().parse(id)),
        eq(caixaMovimento.userId, userId),
      ),
    );
  if (!r.affectedRows) throw new ErroDeUsuario("Movimentação não encontrada");
}

/** Exclui várias movimentações de uma vez; devolve quantas foram excluídas. */
export async function excluirMovimentos(userId: string, ids: number[]) {
  const lista = z
    .array(z.number().int().positive())
    .min(1, "Selecione ao menos uma movimentação")
    .max(5000)
    .parse(ids);
  const [r] = await db
    .delete(caixaMovimento)
    .where(
      and(inArray(caixaMovimento.id, lista), eq(caixaMovimento.userId, userId)),
    );
  if (!r.affectedRows) throw new ErroDeUsuario("Movimentações não encontradas");
  return { excluidas: r.affectedRows };
}

const schemaAlteracaoLote = z
  .object({
    tipo: z.enum(["entrada", "saida"]).optional(),
    data: z
      .string()
      .refine((d) => diaValido(d) !== null, "Data inválida")
      .optional(),
    descricao: z
      .string()
      .trim()
      .min(1, "Informe a descrição")
      .max(200)
      .optional(),
    valor: z
      .number()
      .finite()
      .positive("O valor deve ser maior que zero")
      .max(100_000_000)
      .optional(),
    pago: z.boolean().optional(),
    competencia: z
      .union([
        z.object({
          mes: z
            .string()
            .refine((m) => mesValido(m) !== null, "Competência inválida"),
        }),
        z.object({ meses: z.number().int().min(-12).max(12) }),
      ])
      .optional(),
  })
  .refine(
    (a) => Object.values(a).some((v) => v !== undefined),
    "Escolha o que alterar",
  );

/**
 * Altera várias movimentações de uma vez: só os campos informados mudam, os
 * outros ficam como estão em cada uma. Devolve quantas foram alteradas.
 */
export async function alterarMovimentosEmLote(
  userId: string,
  ids: number[],
  alteracao: AlteracaoMovimentosLote,
) {
  const lista = z
    .array(z.number().int().positive())
    .min(1, "Selecione ao menos uma movimentação")
    .max(5000)
    .parse(ids);
  const a = schemaAlteracaoLote.parse(alteracao);
  const doUsuario = and(
    inArray(caixaMovimento.id, lista),
    eq(caixaMovimento.userId, userId),
  );
  // No MySQL o UPDATE conta só as linhas que mudaram: a contagem vem antes.
  const [{ n }] = await db
    .select({ n: count() })
    .from(caixaMovimento)
    .where(doUsuario);
  if (!n) throw new ErroDeUsuario("Movimentações não encontradas");
  const campos = {
    ...(a.tipo && { tipo: a.tipo }),
    ...(a.descricao && { descricao: a.descricao }),
    ...(a.valor && { valorCentavos: centavos(a.valor) }),
    ...(a.pago !== undefined && { pago: a.pago }),
  };
  if (Object.keys(campos).length)
    await db.update(caixaMovimento).set(campos).where(doUsuario);
  if (a.data) {
    // A competência acompanha a nova data, mantendo a distância de cada uma
    // (ex.: um salário com competência no mês seguinte continua no seguinte).
    const atuais = await db
      .select({
        id: caixaMovimento.id,
        data: caixaMovimento.data,
        competencia: caixaMovimento.competencia,
      })
      .from(caixaMovimento)
      .where(doUsuario);
    const porDistancia = new Map<number, number[]>();
    for (const m of atuais) {
      const k = deslocamentoCompetencia(m.data, m.competencia);
      porDistancia.set(k, [...(porDistancia.get(k) ?? []), m.id]);
    }
    for (const [k, idsGrupo] of porDistancia)
      await db
        .update(caixaMovimento)
        .set({
          data: a.data,
          competencia: somarMesesISO(`${a.data.slice(0, 7)}-01`, k),
        })
        .where(
          and(
            inArray(caixaMovimento.id, idsGrupo),
            eq(caixaMovimento.userId, userId),
          ),
        );
  }
  // Competência escolhida: vale depois da data (a relativa usa a data já nova).
  if (a.competencia)
    await db
      .update(caixaMovimento)
      .set({
        competencia:
          "mes" in a.competencia
            ? `${a.competencia.mes}-01`
            : sql`date_add(date_format(${caixaMovimento.data}, '%Y-%m-01'), interval ${a.competencia.meses} month)`,
      })
      .where(doUsuario);
  return { alteradas: n };
}

/**
 * Copia movimentações de um mês para outro, no mesmo dia (ajustado ao fim do mês
 * quando o mês de destino é mais curto); a competência anda os mesmos meses. Só
 * copia as que são do mês de origem (pela data ou pela competência).
 */
export async function copiarMovimentos(
  userId: string,
  origem: string,
  destino: string,
  ids: number[],
  por: FiltroCaixaPor = "data",
) {
  const [mo, md] = [mesValido(origem), mesValido(destino)];
  if (!mo || !md) throw new ErroDeUsuario("Mês inválido");
  if (mo === md)
    throw new ErroDeUsuario("Escolha um mês diferente para copiar");
  const lista = z
    .array(z.number().int().positive())
    .min(1, "Selecione ao menos uma movimentação")
    .max(500)
    .parse(ids);
  const { inicio, fim } = intervaloDoMes(lerMes(mo));
  const originais = await db
    .select()
    .from(caixaMovimento)
    .where(
      and(
        eq(caixaMovimento.userId, userId),
        inArray(caixaMovimento.id, lista),
        por === "competencia"
          ? eq(caixaMovimento.competencia, inicio)
          : and(gte(caixaMovimento.data, inicio), lt(caixaMovimento.data, fim)),
      ),
    );
  if (!originais.length)
    throw new ErroDeUsuario("Movimentações não encontradas");
  const meses = deslocamentoCompetencia(`${mo}-01`, md);
  await db.insert(caixaMovimento).values(
    originais.map((m) => ({
      userId,
      data: somarMesesISO(m.data, meses),
      descricao: m.descricao,
      tipo: m.tipo,
      valorCentavos: m.valorCentavos,
      competencia: somarMesesISO(m.competencia, meses),
    })),
  );
  return { copiados: originais.length };
}

/**
 * Lança no caixa os lançamentos escolhidos, na data deles: receita vira entrada e
 * despesa vira saída. Pula os que já estão no caixa (mesma data, descrição, tipo e valor).
 */
export async function adicionarLancamentosAoCaixa(
  userId: string,
  ids: number[],
) {
  const lista = z
    .array(z.number().int().positive())
    .min(1, "Selecione ao menos um lançamento")
    .max(500)
    .parse(ids);
  const origens = await db
    .select({
      data: lancamento.data,
      descricao: lancamento.descricao,
      valorCentavos: lancamento.valorCentavos,
      competencia: lancamento.competencia,
      pago: lancamento.pago,
      tipo: categoria.tipo,
    })
    .from(lancamento)
    .innerJoin(categoria, eq(categoria.id, lancamento.categoriaId))
    .where(and(eq(lancamento.userId, userId), inArray(lancamento.id, lista)));
  if (!origens.length) throw new ErroDeUsuario("Lançamentos não encontrados");

  const chave = (m: {
    data: string;
    descricao: string;
    tipo: string;
    valorCentavos: number;
  }) =>
    `${m.data}|${m.tipo}|${m.valorCentavos}|${m.descricao.trim().toLowerCase()}`;
  const existentes = await db
    .select({
      data: caixaMovimento.data,
      descricao: caixaMovimento.descricao,
      tipo: caixaMovimento.tipo,
      valorCentavos: caixaMovimento.valorCentavos,
    })
    .from(caixaMovimento)
    .where(
      and(
        eq(caixaMovimento.userId, userId),
        inArray(caixaMovimento.data, [...new Set(origens.map((o) => o.data))]),
      ),
    );
  const jaNoCaixa = new Set(existentes.map(chave));

  const novos = new Map<string, typeof caixaMovimento.$inferInsert>();
  for (const o of origens) {
    const mov = {
      userId,
      data: o.data,
      descricao: o.descricao,
      tipo: o.tipo === "receita" ? ("entrada" as const) : ("saida" as const),
      valorCentavos: o.valorCentavos,
      // A competência e o pago do lançamento vêm junto.
      competencia: o.competencia,
      pago: o.pago,
    };
    const k = chave(mov);
    if (!jaNoCaixa.has(k)) novos.set(k, mov);
  }
  if (novos.size) await db.insert(caixaMovimento).values([...novos.values()]);
  return {
    adicionados: novos.size,
    jaExistiam: origens.length - novos.size,
    /** Mês ("YYYY-MM") da primeira data, para abrir o caixa nele. */
    mes: origens
      .map((o) => o.data)
      .sort()[0]
      .slice(0, 7),
  };
}
