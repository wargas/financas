import "server-only";

import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { categoria, lancamento, regraCategoria } from "@/lib/db/schema";
import { categoriaDoUsuario } from "@/lib/categorias/guard";
import { alterarCategoriaEmLote } from "@/lib/lancamentos/servico";
import { ErroDeUsuario } from "@/lib/resultado";
import { normalizarTexto, regraPara } from "./aplicar";
import { TERMO_MAX, TERMO_MIN, type RegraCategoria } from "./tipos";

/** As regras do usuário, com a categoria e o tipo dela (para escolher a regra). */
export async function regrasBase(userId: string) {
  return db
    .select({
      id: regraCategoria.id,
      termo: regraCategoria.termo,
      categoriaId: regraCategoria.categoriaId,
      categoriaNome: categoria.nome,
      tipo: categoria.tipo,
    })
    .from(regraCategoria)
    .innerJoin(categoria, eq(categoria.id, regraCategoria.categoriaId))
    .where(eq(regraCategoria.userId, userId))
    .orderBy(asc(regraCategoria.termo));
}

type RegraBase = Awaited<ReturnType<typeof regrasBase>>[number];

/**
 * Lançamentos já cadastrados que cada regra pega (ela é a que vale para a
 * descrição) e estão noutra categoria, por id da regra.
 */
async function lancamentosATrocar(userId: string, regras: RegraBase[]) {
  const porRegra = new Map<number, number[]>(regras.map((r) => [r.id, []]));
  if (!regras.length) return porRegra;
  const lancamentos = await db
    .select({
      id: lancamento.id,
      descricao: lancamento.descricao,
      categoriaId: lancamento.categoriaId,
      tipo: categoria.tipo,
    })
    .from(lancamento)
    .innerJoin(categoria, eq(categoria.id, lancamento.categoriaId))
    .where(eq(lancamento.userId, userId));
  for (const l of lancamentos) {
    const r = regraPara(l.descricao, l.tipo, regras);
    if (r && r.categoriaId !== l.categoriaId) porRegra.get(r.id)!.push(l.id);
  }
  return porRegra;
}

/** As regras com quantos lançamentos cada uma trocaria de categoria. */
export async function regrasDoUsuario(
  userId: string,
): Promise<RegraCategoria[]> {
  const regras = await regrasBase(userId);
  const aTrocar = await lancamentosATrocar(userId, regras);
  return regras.map((r) => ({ ...r, aTrocar: aTrocar.get(r.id)!.length }));
}

const entradaRegra = z.object({
  termo: z
    .string()
    .transform((t) => t.replace(/\s+/g, " ").trim())
    .pipe(
      z
        .string()
        .min(TERMO_MIN, `Use ao menos ${TERMO_MIN} letras no termo`)
        .max(TERMO_MAX, `Use no máximo ${TERMO_MAX} letras no termo`),
    ),
  categoriaId: z.number().int().positive("Escolha a categoria"),
});

/**
 * Cria a regra, ou troca a categoria se já houver uma com o mesmo termo (sem
 * diferenciar acento nem maiúsculas).
 */
export async function salvarRegra(
  userId: string,
  input: z.input<typeof entradaRegra>,
) {
  const { termo, categoriaId } = entradaRegra.parse(input);
  await categoriaDoUsuario(userId, categoriaId);
  const existente = (await regrasBase(userId)).find(
    (r) => normalizarTexto(r.termo) === normalizarTexto(termo),
  );
  if (existente) {
    await db
      .update(regraCategoria)
      .set({ termo, categoriaId })
      .where(
        and(
          eq(regraCategoria.id, existente.id),
          eq(regraCategoria.userId, userId),
        ),
      );
    return { acao: "atualizada" as const };
  }
  await db.insert(regraCategoria).values({ userId, termo, categoriaId });
  return { acao: "criada" as const };
}

export async function excluirRegra(userId: string, id: number) {
  const [r] = await db
    .delete(regraCategoria)
    .where(and(eq(regraCategoria.id, id), eq(regraCategoria.userId, userId)));
  if (!r.affectedRows) throw new ErroDeUsuario("Regra não encontrada");
}

/** Move para a categoria da regra os lançamentos que ela pega e estão noutra. */
export async function aplicarRegra(userId: string, id: number) {
  const regras = await regrasBase(userId);
  const regra = regras.find((r) => r.id === id);
  if (!regra) throw new ErroDeUsuario("Regra não encontrada");
  const ids = (await lancamentosATrocar(userId, regras)).get(id)!;
  if (!ids.length) return { alterados: 0 };
  await alterarCategoriaEmLote(userId, ids, regra.categoriaId);
  return { alterados: ids.length };
}
