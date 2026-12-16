import "server-only";

import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { emprestimo, emprestimoParcela } from "@/lib/db/schema";
import { diaValido } from "@/lib/datas";
import { ErroDeUsuario } from "@/lib/resultado";
import { completarEmprestimo, diasPrimeiroPeriodo } from "./calculo";
import type { EmprestimoEntrada } from "./tipos";

const reais = (rotulo: string) =>
  z
    .number({ error: `Informe ${rotulo}` })
    .positive(`Informe ${rotulo}`)
    .max(1_000_000_000);

const emprestimoSchema = z.object({
  descricao: z.string().trim().min(1, "Informe a descrição").max(150),
  valor: reais("o valor contratado"),
  taxaPercentual: z
    .number()
    .min(0, "Taxa inválida")
    .max(100, "A taxa mensal deve ser no máximo 100%")
    .nullable(),
  parcela: reais("o valor da parcela").nullable(),
  prazo: z
    .number({ error: "Informe o prazo" })
    .int("O prazo é em meses inteiros")
    .min(1, "Informe o prazo")
    .max(600, "Prazo de no máximo 600 meses"),
  primeiraParcela: z
    .string()
    .refine((d) => diaValido(d) !== null, "Data da 1ª parcela inválida")
    .nullable(),
  contratacao: z
    .string()
    .refine((d) => diaValido(d) !== null, "Data da contratação inválida")
    .nullable()
    .default(null),
  balao: z.number().min(0, "Balão inválido").max(1_000_000_000).default(0),
});

export async function salvarEmprestimo(
  userId: string,
  input: EmprestimoEntrada,
) {
  const d = emprestimoSchema.parse(input);
  // Taxa ou parcela em branco: calcula a que faltar pela Tabela Price.
  if (d.contratacao && !d.primeiraParcela)
    throw new ErroDeUsuario(
      "Informe também o vencimento da 1ª parcela para calcular os juros desde a contratação.",
    );
  if (d.contratacao && d.primeiraParcela && d.contratacao >= d.primeiraParcela)
    throw new ErroDeUsuario(
      "A contratação deve ser antes do vencimento da 1ª parcela.",
    );
  if (d.balao >= d.valor)
    throw new ErroDeUsuario("O balão deve ser menor que o valor contratado.");
  const c = completarEmprestimo({
    ...d,
    dias1: diasPrimeiroPeriodo(d.contratacao, d.primeiraParcela),
  });
  if (!c.ok) throw new ErroDeUsuario(c.erro);
  const valores = {
    descricao: d.descricao,
    valorCentavos: Math.round(d.valor * 100),
    taxaMensalPpm: Math.round(c.taxaPercentual * 10_000),
    parcelaCentavos: Math.round(c.parcela * 100),
    prazoMeses: d.prazo,
    primeiraParcela: d.primeiraParcela,
    dataContratacao: d.contratacao,
    balaoCentavos: Math.round(d.balao * 100),
  };
  if (input.id) {
    const [r] = await db
      .update(emprestimo)
      .set(valores)
      .where(and(eq(emprestimo.id, input.id), eq(emprestimo.userId, userId)));
    if (!r.affectedRows) throw new ErroDeUsuario("Empréstimo não encontrado");
  } else {
    await db.insert(emprestimo).values({ ...valores, userId });
  }
}

export async function excluirEmprestimo(userId: string, id: number) {
  const [r] = await db
    .delete(emprestimo)
    .where(and(eq(emprestimo.id, id), eq(emprestimo.userId, userId)));
  if (!r.affectedRows) throw new ErroDeUsuario("Empréstimo não encontrado");
}

const marcacaoSchema = z.object({
  emprestimoId: z.number().int().positive(),
  numeros: z.array(z.number().int().min(1).max(601)).min(1).max(601),
  paga: z.boolean(),
});

/** Marca parcelas como pagas (ou não pagas), sobrepondo a regra pela data. */
export async function marcarParcelas(
  userId: string,
  input: z.input<typeof marcacaoSchema>,
) {
  const d = marcacaoSchema.parse(input);
  const [dono] = await db
    .select({ prazo: emprestimo.prazoMeses, balao: emprestimo.balaoCentavos })
    .from(emprestimo)
    .where(
      and(eq(emprestimo.id, d.emprestimoId), eq(emprestimo.userId, userId)),
    );
  if (!dono) throw new ErroDeUsuario("Empréstimo não encontrado");
  // O balão é a parcela prazo + 1.
  const ultimo = dono.prazo + (dono.balao > 0 ? 1 : 0);
  const numeros = [...new Set(d.numeros)].filter((n) => n <= ultimo);
  if (!numeros.length) throw new ErroDeUsuario("Parcela inválida");
  await db
    .insert(emprestimoParcela)
    .values(
      numeros.map((numero) => ({
        emprestimoId: d.emprestimoId,
        numero,
        paga: d.paga,
      })),
    )
    .onDuplicateKeyUpdate({ set: { paga: d.paga } });
}
