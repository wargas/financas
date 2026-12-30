import "server-only";

import { and, eq, gte, inArray, isNull, like, lte, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { caixaMovimento, despezzasSemEfeito } from "../db/schema";
import { buscarTransacoes, mensagemErroDespezzas } from "../despezzas";
import {
  competenciaDe,
  deslocamentoCompetencia,
  hojeISO,
  somarDiasISO,
} from "../datas";
import { ErroDeUsuario } from "../erros";
import {
  contaConhecida,
  contaPadrao,
  contasDoCaixaOuVazio,
} from "../caixa/contas";
import {
  chaveCaixaFatura,
  chaveCaixaSemEfeito,
  chavesJaImportadas,
  origemCaixa,
  origemCaixaVinculada,
  situacoesNoCaixa,
} from "./chaves";
import { montarItens } from "./despezzas";
import { janelaConciliacao } from "../configuracoes/preferencias";
import {
  daOrigem,
  type CandidatoConciliacao,
  type ConsultaImportacao,
  type ItemCaixa,
} from "./tipos";

/** Só chaves de transações do Despezzas (ver `chaveExterna`): nada de outras origens do caixa. */
const chaveDespezzas = z
  .string()
  .max(120)
  .regex(/^despezzas:[^:\s]+:\d{4}-\d{2}-\d{2}$/, "Lançamento inválido");

const diasEntre = (de: string, ate: string) =>
  Math.round(
    (Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) /
      86_400_000,
  );

type Movimento = {
  data: string;
  tipo: "entrada" | "saida";
  valorCentavos: number;
};
type Candidato = Movimento & {
  id: number;
  descricao: string;
  origem: string | null;
};

/**
 * Movimentações do caixa ainda sem vínculo (lançadas à mão, vindas de um
 * lançamento ou faturas exportadas) que podem ser estes movimentos: mesmo tipo e
 * valor, com data a até `janela` dias.
 */
async function candidatosNoCaixa(
  userId: string,
  movimentos: Movimento[],
  janela: number,
) {
  if (!movimentos.length) return [];
  const datas = movimentos.map((m) => m.data).sort();
  return db
    .select({
      id: caixaMovimento.id,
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
        gte(caixaMovimento.data, somarDiasISO(datas[0], -janela)),
        lte(caixaMovimento.data, somarDiasISO(datas.at(-1)!, janela)),
        inArray(caixaMovimento.valorCentavos, [
          ...new Set(movimentos.map((m) => m.valorCentavos)),
        ]),
        or(
          isNull(caixaMovimento.origem),
          like(caixaMovimento.origem, "fatura:%"),
        ),
      ),
    );
}

/** A mais próxima na data entre as que batem, fora as já usadas. */
function parDe(
  m: Movimento,
  candidatos: Candidato[],
  usados: Set<number>,
  janela: number,
) {
  return candidatos
    .filter(
      (c) =>
        !usados.has(c.id) &&
        c.tipo === m.tipo &&
        c.valorCentavos === m.valorCentavos &&
        Math.abs(diasEntre(m.data, c.data)) <= janela,
    )
    .sort(
      (a, b) =>
        Math.abs(diasEntre(m.data, a.data)) -
        Math.abs(diasEntre(m.data, b.data)),
    )[0];
}

const movimentoDe = (i: {
  data: string;
  tipo: string;
  valor: number;
}): Movimento => ({
  data: i.data,
  tipo: i.tipo === "receita" ? "entrada" : "saida",
  valorCentavos: Math.round(i.valor * 100),
});

async function itensDoDespezzas(userId: string, consulta: ConsultaImportacao) {
  return buscarTransacoes(userId, consulta)
    .then((t) =>
      montarItens(
        userId,
        t.filter((x) => daOrigem(x, consulta.tipoOrigem)),
      ),
    )
    .catch((e) => {
      // Sem credenciais segue como está: a tela mostra o aviso próprio.
      throw e instanceof ErroDeUsuario
        ? e
        : new ErroDeUsuario(mensagemErroDespezzas(e));
    });
}

/** Transações do Despezzas no período, cruzadas com o fluxo de caixa. */
export async function itensParaCaixa(
  userId: string,
  consulta: ConsultaImportacao,
): Promise<ItemCaixa[]> {
  const itens = await itensDoDespezzas(userId, consulta);
  if (!itens.length) return [];
  const chaves = itens.map((i) => i.chave);
  const [situacoes, lancados] = await Promise.all([
    situacoesNoCaixa(userId, chaves),
    chavesJaImportadas(userId, chaves),
  ]);
  const soltos = itens.filter((i) => !situacoes.has(i.chave));
  const janela = await janelaConciliacao(userId);
  const candidatos = await candidatosNoCaixa(
    userId,
    soltos.map(movimentoDe),
    janela,
  );
  const usados = new Set<number>();
  // Na ordem da data, como na hora de lançar.
  const parecidas = new Map<string, ItemCaixa["parecida"]>();
  for (const i of [...soltos].sort((a, b) => a.data.localeCompare(b.data))) {
    const par = parDe(movimentoDe(i), candidatos, usados, janela);
    if (!par) continue;
    usados.add(par.id);
    parecidas.set(i.chave, {
      descricao: par.descricao,
      data: par.data,
      fatura: !!par.origem,
    });
  }
  return itens.map((i) => ({
    chave: i.chave,
    titulo: i.titulo,
    descricao: i.descricao,
    data: i.data,
    valor: i.valor,
    tipo: i.tipo,
    origem: i.origem,
    cartao: i.formaPagamento === "cartao",
    natureza: i.natureza,
    parcela: i.parcela,
    situacao: situacoes.get(i.chave) ?? null,
    lancamento: lancados.has(i.chave),
    parecida: parecidas.get(i.chave) ?? null,
  }));
}

export const entradaNoCaixa = z.object({
  itens: z
    .array(
      z.object({
        chave: chaveDespezzas,
        competencia: z
          .string()
          .regex(/^\d{4}-\d{2}$/)
          .optional(), // padrão: mês da data
      }),
    )
    .min(1, "Selecione ao menos um lançamento")
    .max(500),
});

/**
 * Lança as transações escolhidas no fluxo de caixa, sem lançamento (despesa ou
 * receita). O que já está no caixa não é repetido: uma movimentação sem vínculo
 * do mesmo tipo e valor, com data próxima, é vinculada; uma fatura exportada
 * pela página de cartões nas mesmas condições já é este pagamento.
 */
export async function lancarNoCaixa(
  userId: string,
  consulta: ConsultaImportacao,
  input: z.input<typeof entradaNoCaixa>,
) {
  const { itens } = entradaNoCaixa.parse(input);
  // Os dados vêm de novo do Despezzas: o cliente só diz quais e a competência.
  const porChave = new Map(
    (await itensDoDespezzas(userId, consulta)).map((i) => [i.chave, i]),
  );
  const situacoes = await situacoesNoCaixa(
    userId,
    itens.map((i) => i.chave),
  );
  // Na conta do Despezzas por onde a transação passou; compras no cartão, na padrão.
  const [contas, padrao] = await Promise.all([
    contasDoCaixaOuVazio(userId),
    contaPadrao(userId),
  ]);
  const contaDoItem = (i: { formaPagamento: string; origemId: string | null }) =>
    i.formaPagamento === "cartao" ? null : contaConhecida(contas, i.origemId);
  const movimentos = [
    ...new Map(itens.map((i) => [i.chave, i])).values(),
  ].flatMap(({ chave, competencia }) => {
    const item = porChave.get(chave);
    if (!item)
      throw new ErroDeUsuario(
        "Um dos lançamentos não existe mais no Despezzas. Busque de novo.",
      );
    if (situacoes.has(chave)) return [];
    if (
      competencia &&
      Math.abs(deslocamentoCompetencia(item.data, competencia)) > 12
    )
      throw new ErroDeUsuario(
        `"${item.titulo}": a competência deve estar a no máximo 12 meses da data.`,
      );
    return [
      {
        chave,
        descricao: item.titulo.slice(0, 200),
        competencia: `${competencia ?? competenciaDe(item.data)}-01`,
        contaDoDespezzas: contaDoItem(item),
        ...movimentoDe(item),
      },
    ];
  });

  const janela = await janelaConciliacao(userId);
  const candidatos = await candidatosNoCaixa(userId, movimentos, janela);
  const usados = new Set<number>();
  const novos: (typeof caixaMovimento.$inferInsert)[] = [];
  const vincular: {
    id: number;
    chave: string;
    pago: boolean;
    contaId: string | null;
  }[] = [];
  const faturas: string[] = [];
  // O que já aconteceu no banco (até hoje) entra no caixa como pago.
  const hoje = hojeISO();
  for (const { chave, contaDoDespezzas, ...m } of [...movimentos].sort(
    (a, b) => a.data.localeCompare(b.data),
  )) {
    const pago = m.data <= hoje;
    const par = parDe(m, candidatos, usados, janela);
    if (!par) {
      novos.push({
        userId,
        ...m,
        pago,
        origem: origemCaixa(chave),
        contaId: contaDoDespezzas ?? padrao,
      });
      continue;
    }
    usados.add(par.id);
    if (par.origem) faturas.push(chave);
    else vincular.push({ id: par.id, chave, pago, contaId: contaDoDespezzas });
  }

  await db.transaction(async (tx) => {
    if (novos.length)
      await tx
        .insert(caixaMovimento)
        .values(novos)
        .onDuplicateKeyUpdate({ set: { id: sql`id` } });
    for (const v of vincular)
      await tx
        .update(caixaMovimento)
        .set({
          origem: origemCaixaVinculada(v.chave),
          ...(v.pago && { pago: true }),
          // A conta passa a ser a da transação no Despezzas.
          ...(v.contaId && { contaId: v.contaId }),
        })
        .where(
          and(eq(caixaMovimento.id, v.id), eq(caixaMovimento.userId, userId)),
        );
    if (faturas.length)
      await tx
        .insert(despezzasSemEfeito)
        .values(faturas.map((c) => ({ userId, chave: chaveCaixaFatura(c) })))
        .onDuplicateKeyUpdate({ set: { chave: sql`chave` } });
  });
  return {
    adicionados: novos.length,
    vinculados: vincular.length,
    faturas: faturas.length,
    jaEstavam: itens.length - movimentos.length,
    mes:
      movimentos
        .map((m) => m.data)
        .sort()[0]
        ?.slice(0, 7) ?? null,
  };
}

const listaDeChaves = z
  .array(chaveDespezzas)
  .min(1, "Selecione ao menos um lançamento")
  .max(1000);

/** Marca (ou desmarca) as transações como "sem efeito" no caixa. */
export async function semEfeitoNoCaixa(
  userId: string,
  chaves: string[],
  semEfeito: boolean,
) {
  const lista = [...new Set(listaDeChaves.parse(chaves))];
  if (semEfeito)
    await db
      .insert(despezzasSemEfeito)
      .values(lista.map((c) => ({ userId, chave: chaveCaixaSemEfeito(c) })))
      .onDuplicateKeyUpdate({ set: { chave: sql`chave` } });
  else
    await db
      .delete(despezzasSemEfeito)
      .where(
        and(
          eq(despezzasSemEfeito.userId, userId),
          inArray(despezzasSemEfeito.chave, lista.map(chaveCaixaSemEfeito)),
        ),
      );
}

/**
 * Desfaz a conciliação no caixa: apaga a movimentação criada por ela, solta o
 * vínculo (sem apagar) da que já estava lá e esquece a fatura e o "sem efeito".
 */
export async function desfazerNoCaixa(userId: string, chaves: string[]) {
  const lista = [...new Set(listaDeChaves.parse(chaves))];
  await db.transaction(async (tx) => {
    await tx
      .delete(caixaMovimento)
      .where(
        and(
          eq(caixaMovimento.userId, userId),
          inArray(caixaMovimento.origem, lista.map(origemCaixa)),
        ),
      );
    await tx
      .update(caixaMovimento)
      .set({ origem: null })
      .where(
        and(
          eq(caixaMovimento.userId, userId),
          inArray(caixaMovimento.origem, lista.map(origemCaixaVinculada)),
        ),
      );
    await tx
      .delete(despezzasSemEfeito)
      .where(
        and(
          eq(despezzasSemEfeito.userId, userId),
          inArray(despezzasSemEfeito.chave, [
            ...lista.map(chaveCaixaFatura),
            ...lista.map(chaveCaixaSemEfeito),
          ]),
        ),
      );
  });
}

/** Movimentação do caixa do usuário ainda sem vínculo (lançada à mão). */
async function movimentoSemVinculo(userId: string, id: number) {
  const [m] = await db
    .select({
      id: caixaMovimento.id,
      data: caixaMovimento.data,
      tipo: caixaMovimento.tipo,
      valorCentavos: caixaMovimento.valorCentavos,
      origem: caixaMovimento.origem,
    })
    .from(caixaMovimento)
    .where(
      and(
        eq(caixaMovimento.userId, userId),
        eq(caixaMovimento.id, z.number().int().positive().parse(id)),
      ),
    );
  if (!m) throw new ErroDeUsuario("Movimentação não encontrada");
  if (m.origem)
    throw new ErroDeUsuario(
      "Esta movimentação já está ligada ao Despezzas ou a uma fatura.",
    );
  return m;
}

/**
 * Transações de conta do Despezzas que podem ser esta movimentação do caixa: mesmo
 * tipo e valor, até o intervalo de dias das preferências antes ou depois, que ainda não estão
 * no caixa. Mais próximas na data primeiro.
 */
export async function candidatosConciliacaoCaixa(
  userId: string,
  movimentoId: number,
): Promise<CandidatoConciliacao[]> {
  const [m, janela] = await Promise.all([
    movimentoSemVinculo(userId, movimentoId),
    janelaConciliacao(userId),
  ]);
  const itens = (
    await itensDoDespezzas(userId, {
      de: somarDiasISO(m.data, -janela),
      ate: somarDiasISO(m.data, janela),
      busca: null,
      origem: null,
      // Compras no cartão não passam pelo caixa: só as contas.
      tipoOrigem: "conta",
    })
  ).filter(
    (i) =>
      i.natureza !== "saldo_anterior" &&
      movimentoDe(i).tipo === m.tipo &&
      Math.round(i.valor * 100) === m.valorCentavos &&
      Math.abs(diasEntre(m.data, i.data)) <= janela,
  );
  const noCaixa = await situacoesNoCaixa(
    userId,
    itens.map((i) => i.chave),
  );
  return itens
    .filter((i) => !noCaixa.has(i.chave))
    .map((i) => ({
      chave: i.chave,
      titulo: i.titulo,
      descricao: i.descricao,
      data: i.data,
      valor: i.valor,
      origem: i.origem,
      origemId: i.origemId,
      formaPagamento: i.formaPagamento,
      pago: i.pago,
      parcela: i.parcela,
      aVista: false,
      dias: diasEntre(m.data, i.data),
    }))
    .sort(
      (a, b) =>
        Math.abs(a.dias) - Math.abs(b.dias) || a.data.localeCompare(b.data),
    );
}

export const entradaConciliacaoCaixa = z.object({
  movimentoId: z.number().int().positive(),
  chave: chaveDespezzas,
});

/**
 * Liga a movimentação do caixa lançada à mão à transação do Despezzas: a
 * conciliação do caixa não a traz de novo. Descrição, data e valor continuam os da
 * movimentação; se a transação já aconteceu (até hoje), marca como pago.
 */
export async function conciliarMovimentoCaixa(
  userId: string,
  input: z.input<typeof entradaConciliacaoCaixa>,
) {
  const { movimentoId, chave } = entradaConciliacaoCaixa.parse(input);
  // Confere de novo no Despezzas: o cliente só diz qual.
  const item = (await candidatosConciliacaoCaixa(userId, movimentoId)).find(
    (c) => c.chave === chave,
  );
  if (!item)
    throw new ErroDeUsuario(
      "Essa transação do Despezzas não serve mais para esta movimentação (já está no caixa ou mudou). Busque de novo.",
    );
  const pago = item.data <= hojeISO();
  // A conta passa a ser a da transação no Despezzas.
  const contaId = contaConhecida(
    await contasDoCaixaOuVazio(userId),
    item.origemId,
  );
  await db
    .update(caixaMovimento)
    .set({
      origem: origemCaixaVinculada(chave),
      ...(pago && { pago: true }),
      ...(contaId && { contaId }),
    })
    .where(
      and(
        eq(caixaMovimento.id, movimentoId),
        eq(caixaMovimento.userId, userId),
        isNull(caixaMovimento.origem),
      ),
    );
  return { pago };
}

/**
 * Desfaz a conciliação de uma movimentação ligada ao Despezzas por conciliação:
 * ela volta a ser lançada à mão (nada é apagado).
 */
export async function desfazerConciliacaoMovimento(
  userId: string,
  movimentoId: number,
) {
  const id = z.number().int().positive().parse(movimentoId);
  const [m] = await db
    .select({ origem: caixaMovimento.origem })
    .from(caixaMovimento)
    .where(and(eq(caixaMovimento.userId, userId), eq(caixaMovimento.id, id)));
  if (!m) throw new ErroDeUsuario("Movimentação não encontrada");
  if (!m.origem?.startsWith("vinculo:"))
    throw new ErroDeUsuario("Esta movimentação não foi conciliada.");
  await db
    .update(caixaMovimento)
    .set({ origem: null })
    .where(and(eq(caixaMovimento.userId, userId), eq(caixaMovimento.id, id)));
}
