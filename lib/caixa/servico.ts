import "server-only";
import { and, eq, gte, inArray, lt } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { caixaMovimento, caixaSaldoInicial, categoria, lancamento } from "@/lib/db/schema";
import {
  deslocamentoCompetencia,
  diaValido,
  intervaloDoMes,
  lerMes,
  mesValido,
  somarMesesISO,
} from "@/lib/datas";
import { ErroDeUsuario } from "@/lib/resultado";
import type { MovimentoInput } from "./tipos";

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
});

export async function salvarMovimento(userId: string, input: MovimentoInput) {
  const d = schemaMovimento.parse(input);
  const valores = {
    data: d.data,
    descricao: d.descricao,
    tipo: d.tipo,
    valorCentavos: centavos(d.valor),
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

/** Define o saldo inicial do mês ("YYYY-MM"); `null` volta ao cálculo automático. */
export async function definirSaldoInicial(
  userId: string,
  mes: string,
  valor: number | null,
) {
  const m = mesValido(mes);
  if (!m) throw new ErroDeUsuario("Mês inválido");
  const inicio = `${m}-01`;
  if (valor === null) {
    await db
      .delete(caixaSaldoInicial)
      .where(
        and(
          eq(caixaSaldoInicial.userId, userId),
          eq(caixaSaldoInicial.mes, inicio),
        ),
      );
    return;
  }
  const v = centavos(
    z.number().finite().min(-100_000_000).max(100_000_000).parse(valor),
  );
  await db
    .insert(caixaSaldoInicial)
    .values({ userId, mes: inicio, valorCentavos: v })
    .onDuplicateKeyUpdate({ set: { valorCentavos: v } });
}

/**
 * Copia movimentações de um mês para outro, no mesmo dia (ajustado ao fim do mês
 * quando o mês de destino é mais curto). Só copia as que são do mês de origem.
 */
export async function copiarMovimentos(
  userId: string,
  origem: string,
  destino: string,
  ids: number[],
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
        gte(caixaMovimento.data, inicio),
        lt(caixaMovimento.data, fim),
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
    })),
  );
  return { copiados: originais.length };
}

/**
 * Lança no caixa os lançamentos escolhidos, na data deles: receita vira entrada e
 * despesa vira saída. Pula os que já estão no caixa (mesma data, descrição, tipo e valor).
 */
export async function adicionarLancamentosAoCaixa(userId: string, ids: number[]) {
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
      tipo: categoria.tipo,
    })
    .from(lancamento)
    .innerJoin(categoria, eq(categoria.id, lancamento.categoriaId))
    .where(and(eq(lancamento.userId, userId), inArray(lancamento.id, lista)));
  if (!origens.length) throw new ErroDeUsuario("Lançamentos não encontrados");

  const chave = (m: { data: string; descricao: string; tipo: string; valorCentavos: number }) =>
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
    };
    const k = chave(mov);
    if (!jaNoCaixa.has(k)) novos.set(k, mov);
  }
  if (novos.size) await db.insert(caixaMovimento).values([...novos.values()]);
  return {
    adicionados: novos.size,
    jaExistiam: origens.length - novos.size,
    /** Mês ("YYYY-MM") da primeira data, para abrir o caixa nele. */
    mes: origens.map((o) => o.data).sort()[0].slice(0, 7),
  };
}
