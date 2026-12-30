import "server-only";
import { randomUUID } from "node:crypto";
import { and, count, eq, gte, inArray, isNotNull, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { caixaMovimento, categoria, lancamento } from "../db/schema";
import {
  deslocamentoCompetencia,
  diaValido,
  intervaloDoMes,
  lerMes,
  mesValido,
  somarMesesISO,
} from "../datas";
import { ErroDeUsuario } from "../erros";
import { listarOrigens } from "../despezzas";
import {
  contaConhecida,
  contaOuPadrao,
  contaPadrao,
  validarContas,
} from "./contas";
import type {
  AlteracaoMovimentosLote,
  FiltroCaixaPor,
  MovimentoInput,
  TransferenciaInput,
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
  contaId: z.string().min(1).max(64).optional(),
});

const idConta = z.string().min(1, "Escolha a conta").max(64);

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
    const [atual] = await db
      .select({
        transferenciaId: caixaMovimento.transferenciaId,
        contaId: caixaMovimento.contaId,
      })
      .from(caixaMovimento)
      .where(
        and(eq(caixaMovimento.id, d.id), eq(caixaMovimento.userId, userId)),
      );
    if (!atual) throw new ErroDeUsuario("Movimentação não encontrada");
    if (atual.transferenciaId)
      throw new ErroDeUsuario(
        "Esta movimentação é parte de uma transferência: edite a transferência.",
      );
    // Manter a conta vale mesmo se ela foi removida do Despezzas; trocar, só por
    // uma que existe.
    if (d.contaId && d.contaId !== atual.contaId)
      await validarContas(userId, [d.contaId]);
    const [r] = await db
      .update(caixaMovimento)
      .set({ ...valores, ...(d.contaId && { contaId: d.contaId }) })
      .where(
        and(eq(caixaMovimento.id, d.id), eq(caixaMovimento.userId, userId)),
      );
    if (!r.affectedRows) throw new ErroDeUsuario("Movimentação não encontrada");
  } else {
    const contaId = await contaOuPadrao(userId, d.contaId);
    await db.insert(caixaMovimento).values({ userId, ...valores, contaId });
  }
}

const schemaTransferencia = z
  .object({
    id: z.string().uuid().optional(),
    data: z.string().refine((d) => diaValido(d) !== null, "Data inválida"),
    descricao: z.string().trim().max(200).optional(),
    valor: z
      .number()
      .finite()
      .positive("O valor deve ser maior que zero")
      .max(100_000_000),
    contaOrigem: idConta,
    contaDestino: idConta,
    competencia: z
      .string()
      .refine((m) => mesValido(m) !== null, "Competência inválida")
      .optional(),
    pago: z.boolean().optional(),
  })
  .refine(
    (t) => t.contaOrigem !== t.contaDestino,
    "As contas de saída e de entrada devem ser diferentes",
  );

/**
 * Transfere dinheiro entre contas: uma saída na conta de origem e uma entrada na
 * de destino, com a mesma data, valor e competência (ligadas pelo mesmo id). Com
 * `id`, altera as duas da transferência existente.
 */
export async function salvarTransferencia(
  userId: string,
  input: TransferenciaInput,
) {
  const t = schemaTransferencia.parse(input);
  const contas = (await listarOrigens(userId)).contas;
  // Editando, as contas que a transferência já tem valem mesmo se foram
  // removidas do Despezzas.
  const atuais = t.id
    ? (
        await db
          .select({ contaId: caixaMovimento.contaId })
          .from(caixaMovimento)
          .where(
            and(
              eq(caixaMovimento.userId, userId),
              eq(caixaMovimento.transferenciaId, t.id),
            ),
          )
      ).map((m) => m.contaId)
    : [];
  const nome = (id: string) => {
    const c = contas.find((x) => x.id === id);
    if (c) return c.nome;
    if (atuais.includes(id)) return "Conta removida";
    throw new ErroDeUsuario("Conta não encontrada no Despezzas");
  };
  const [origem, destino] = [nome(t.contaOrigem), nome(t.contaDestino)];
  const descricao = (
    t.descricao || `Transferência ${origem} → ${destino}`
  ).slice(0, 200);
  const comuns = {
    data: t.data,
    descricao,
    valorCentavos: centavos(t.valor),
    competencia: competenciaDoMovimento(t.data, t.competencia),
    ...(t.pago !== undefined && { pago: t.pago }),
  };
  if (!t.id) {
    const id = randomUUID();
    await db.insert(caixaMovimento).values([
      {
        userId,
        ...comuns,
        tipo: "saida",
        contaId: t.contaOrigem,
        transferenciaId: id,
      },
      {
        userId,
        ...comuns,
        tipo: "entrada",
        contaId: t.contaDestino,
        transferenciaId: id,
      },
    ]);
    return { id };
  }
  const daTransferencia = and(
    eq(caixaMovimento.userId, userId),
    eq(caixaMovimento.transferenciaId, t.id),
  );
  const [{ n }] = await db
    .select({ n: count() })
    .from(caixaMovimento)
    .where(daTransferencia);
  if (!n) throw new ErroDeUsuario("Transferência não encontrada");
  await db.transaction(async (tx) => {
    for (const [tipo, contaId] of [
      ["saida", t.contaOrigem],
      ["entrada", t.contaDestino],
    ] as const)
      await tx
        .update(caixaMovimento)
        .set({ ...comuns, contaId })
        .where(and(daTransferencia, eq(caixaMovimento.tipo, tipo)));
  });
  return { id: t.id };
}

/** Os ids mais as outras pernas das transferências entre eles (do usuário). */
async function comPernasDasTransferencias(userId: string, ids: number[]) {
  const transferencias = await db
    .selectDistinct({ id: caixaMovimento.transferenciaId })
    .from(caixaMovimento)
    .where(
      and(
        eq(caixaMovimento.userId, userId),
        inArray(caixaMovimento.id, ids),
        isNotNull(caixaMovimento.transferenciaId),
      ),
    );
  if (!transferencias.length) return { ids, transferencias: 0 };
  const pernas = await db
    .select({ id: caixaMovimento.id })
    .from(caixaMovimento)
    .where(
      and(
        eq(caixaMovimento.userId, userId),
        inArray(
          caixaMovimento.transferenciaId,
          transferencias.map((t) => t.id!),
        ),
      ),
    );
  return {
    ids: [...new Set([...ids, ...pernas.map((p) => p.id)])],
    transferencias: transferencias.length,
  };
}

/** Exclui a movimentação (a transferência inteira, se for parte de uma). */
export async function excluirMovimento(userId: string, id: number) {
  const { ids } = await comPernasDasTransferencias(userId, [
    z.number().int().positive().parse(id),
  ]);
  const [r] = await db
    .delete(caixaMovimento)
    .where(
      and(inArray(caixaMovimento.id, ids), eq(caixaMovimento.userId, userId)),
    );
  if (!r.affectedRows) throw new ErroDeUsuario("Movimentação não encontrada");
}

/**
 * Exclui várias movimentações de uma vez (as transferências, inteiras); devolve
 * quantas foram excluídas.
 */
export async function excluirMovimentos(userId: string, ids: number[]) {
  const { ids: lista } = await comPernasDasTransferencias(
    userId,
    z
      .array(z.number().int().positive())
      .min(1, "Selecione ao menos uma movimentação")
      .max(5000)
      .parse(ids),
  );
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
    contaId: z.string().min(1).max(64).optional(),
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
 * outros ficam como estão em cada uma. Numa transferência, data, descrição,
 * valor, pago e competência mudam nas duas pernas; tipo e conta não mudam.
 * Devolve quantas foram alteradas (as escolhidas, sem contar as outras pernas).
 */
export async function alterarMovimentosEmLote(
  userId: string,
  ids: number[],
  alteracao: AlteracaoMovimentosLote,
) {
  const escolhidas = z
    .array(z.number().int().positive())
    .min(1, "Selecione ao menos uma movimentação")
    .max(5000)
    .parse(ids);
  const a = schemaAlteracaoLote.parse(alteracao);
  const { ids: lista, transferencias } = await comPernasDasTransferencias(
    userId,
    escolhidas,
  );
  if (transferencias && (a.tipo || a.contaId))
    throw new ErroDeUsuario(
      "Transferências não mudam de tipo nem de conta em lote: tire-as da seleção ou edite cada transferência.",
    );
  if (a.contaId) await validarContas(userId, [a.contaId]);
  const doUsuario = and(
    inArray(caixaMovimento.id, lista),
    eq(caixaMovimento.userId, userId),
  );
  // No MySQL o UPDATE conta só as linhas que mudaram: a contagem vem antes.
  const [{ n }] = await db
    .select({ n: count() })
    .from(caixaMovimento)
    .where(
      and(
        inArray(caixaMovimento.id, escolhidas),
        eq(caixaMovimento.userId, userId),
      ),
    );
  if (!n) throw new ErroDeUsuario("Movimentações não encontradas");
  const campos = {
    ...(a.tipo && { tipo: a.tipo }),
    ...(a.descricao && { descricao: a.descricao }),
    ...(a.valor && { valorCentavos: centavos(a.valor) }),
    ...(a.pago !== undefined && { pago: a.pago }),
    ...(a.contaId && { contaId: a.contaId }),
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
  // Cada transferência copiada vira uma nova (as pernas copiadas juntas seguem ligadas).
  const novasTransferencias = new Map<string, string>();
  const transferenciaNova = (id: string | null) => {
    if (!id) return null;
    if (!novasTransferencias.has(id)) novasTransferencias.set(id, randomUUID());
    return novasTransferencias.get(id)!;
  };
  await db.insert(caixaMovimento).values(
    originais.map((m) => ({
      userId,
      data: somarMesesISO(m.data, meses),
      descricao: m.descricao,
      tipo: m.tipo,
      valorCentavos: m.valorCentavos,
      competencia: somarMesesISO(m.competencia, meses),
      contaId: m.contaId,
      transferenciaId: transferenciaNova(m.transferenciaId),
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
      formaPagamento: lancamento.formaPagamento,
      origemId: lancamento.origemId,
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
  // Na conta por onde o lançamento passou (à vista); senão, na padrão.
  const [contas, padrao] = await Promise.all([
    listarOrigens(userId)
      .then((o) => o.contas)
      .catch(() => []),
    contaPadrao(userId),
  ]);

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
      contaId:
        (o.formaPagamento !== "cartao" && contaConhecida(contas, o.origemId)) ||
        padrao,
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
