import "server-only";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { caixaMovimento, caixaSaldoInicial } from "@/lib/db/schema";
import { diaValido, mesValido } from "@/lib/datas";
import { ErroDeUsuario } from "@/lib/resultado";
import type { MovimentoInput } from "./tipos";

const centavos = (v: number) => Math.round(v * 100);

const schemaMovimento = z.object({
  id: z.number().int().positive().optional(),
  data: z.string().refine((d) => diaValido(d) !== null, "Data inválida"),
  descricao: z.string().trim().min(1, "Informe a descrição").max(200),
  tipo: z.enum(["entrada", "saida"]),
  valor: z.number().finite().positive("O valor deve ser maior que zero").max(100_000_000),
});

export async function salvarMovimento(userId: string, input: MovimentoInput) {
  const d = schemaMovimento.parse(input);
  const valores = { data: d.data, descricao: d.descricao, tipo: d.tipo, valorCentavos: centavos(d.valor) };
  if (d.id) {
    const [r] = await db
      .update(caixaMovimento)
      .set(valores)
      .where(and(eq(caixaMovimento.id, d.id), eq(caixaMovimento.userId, userId)));
    if (!r.affectedRows) throw new ErroDeUsuario("Movimentação não encontrada");
  } else {
    await db.insert(caixaMovimento).values({ userId, ...valores });
  }
}

export async function excluirMovimento(userId: string, id: number) {
  const [r] = await db
    .delete(caixaMovimento)
    .where(and(eq(caixaMovimento.id, z.number().int().positive().parse(id)), eq(caixaMovimento.userId, userId)));
  if (!r.affectedRows) throw new ErroDeUsuario("Movimentação não encontrada");
}

/** Define o saldo inicial do mês ("YYYY-MM"); `null` volta ao cálculo automático. */
export async function definirSaldoInicial(userId: string, mes: string, valor: number | null) {
  const m = mesValido(mes);
  if (!m) throw new ErroDeUsuario("Mês inválido");
  const inicio = `${m}-01`;
  if (valor === null) {
    await db
      .delete(caixaSaldoInicial)
      .where(and(eq(caixaSaldoInicial.userId, userId), eq(caixaSaldoInicial.mes, inicio)));
    return;
  }
  const v = centavos(z.number().finite().min(-100_000_000).max(100_000_000).parse(valor));
  await db
    .insert(caixaSaldoInicial)
    .values({ userId, mes: inicio, valorCentavos: v })
    .onDuplicateKeyUpdate({ set: { valorCentavos: v } });
}
