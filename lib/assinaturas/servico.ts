import "server-only";

import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { assinatura, FORMAS_PAGAMENTO, lancamento } from "@/lib/db/schema";
import { categoriaDoUsuario } from "@/lib/categorias/guard";
import { cartoesDoDespezzas } from "@/lib/faturas/despezzas";
import { ErroDeUsuario } from "@/lib/resultado";
import { vencimentoNoMes } from "./calculo";
import type { AssinaturaEntrada, LancamentoAssinaturasEntrada } from "./tipos";
import { agendarAvisoMetas } from "@/lib/notificacoes/metas";

const assinaturaSchema = z.object({
  descricao: z.string().trim().min(1, "Informe a descrição").max(150),
  valor: z
    .number({ error: "Informe o valor mensal" })
    .positive("Informe o valor mensal")
    .max(1_000_000_000),
  diaVencimento: z
    .number({ error: "Informe o dia do vencimento" })
    .int("Dia do vencimento inválido")
    .min(1, "O dia do vencimento vai de 1 a 31")
    .max(31, "O dia do vencimento vai de 1 a 31"),
  cartaoId: z.string().trim().min(1).max(64).nullable().default(null),
  nomeNaFatura: z
    .string()
    .trim()
    .max(120, "Nome na fatura: até 120 caracteres")
    .nullish()
    .transform((v) => v || null),
});

/**
 * Confere o cartão nos cartões do Despezzas do usuário e guarda o nome dele.
 * O cartão que a assinatura já tinha continua valendo, mesmo que não esteja mais
 * na lista (removido no Despezzas ou sem acesso a ele agora).
 */
export async function cartaoEscolhido(
  userId: string,
  cartaoId: string | null,
  atual?: { cartaoId: string | null; cartaoNome: string | null },
) {
  if (!cartaoId) return { cartaoId: null, cartaoNome: null };
  if (atual?.cartaoId === cartaoId)
    return { cartaoId, cartaoNome: atual.cartaoNome };
  const cartao = (await cartoesDoDespezzas(userId)).find(
    (c) => c.id === cartaoId,
  );
  if (!cartao) throw new ErroDeUsuario("Cartão não encontrado no Despezzas");
  return { cartaoId: cartao.id, cartaoNome: cartao.nome.slice(0, 120) };
}

export async function salvarAssinatura(
  userId: string,
  input: AssinaturaEntrada,
) {
  const d = assinaturaSchema.parse(input);
  const valores = {
    descricao: d.descricao,
    valorCentavos: Math.round(d.valor * 100),
    diaVencimento: d.diaVencimento,
    nomeNaFatura: d.nomeNaFatura,
  };
  if (input.id) {
    // affectedRows do MySQL não conta linhas sem mudança: confere o dono antes.
    const [atual] = await db
      .select({
        cartaoId: assinatura.cartaoId,
        cartaoNome: assinatura.cartaoNome,
      })
      .from(assinatura)
      .where(and(eq(assinatura.id, input.id), eq(assinatura.userId, userId)));
    if (!atual) throw new ErroDeUsuario("Assinatura não encontrada");
    await db
      .update(assinatura)
      .set({
        ...valores,
        ...(await cartaoEscolhido(userId, d.cartaoId, atual)),
      })
      .where(and(eq(assinatura.id, input.id), eq(assinatura.userId, userId)));
  } else {
    await db.insert(assinatura).values({
      ...valores,
      ...(await cartaoEscolhido(userId, d.cartaoId)),
      userId,
    });
  }
}

/**
 * Define (ou limpa, com vazio/null) o nome na fatura de uma assinatura: o trecho
 * do título da cobrança no cartão usado para reconhecê-la.
 */
export async function definirNomeNaFatura(
  userId: string,
  id: number,
  nomeNaFatura: string | null,
) {
  const { nomeNaFatura: nome } = assinaturaSchema
    .pick({ nomeNaFatura: true })
    .parse({ nomeNaFatura });
  const [atual] = await db
    .select({ id: assinatura.id })
    .from(assinatura)
    .where(and(eq(assinatura.id, id), eq(assinatura.userId, userId)));
  if (!atual) throw new ErroDeUsuario("Assinatura não encontrada");
  await db
    .update(assinatura)
    .set({ nomeNaFatura: nome })
    .where(and(eq(assinatura.id, id), eq(assinatura.userId, userId)));
  return nome;
}

export async function excluirAssinatura(userId: string, id: number) {
  const [r] = await db
    .delete(assinatura)
    .where(and(eq(assinatura.id, id), eq(assinatura.userId, userId)));
  if (!r.affectedRows) throw new ErroDeUsuario("Assinatura não encontrada");
}

const lancamentoSchema = z.object({
  ids: z
    .array(z.number().int().positive())
    .min(1, "Escolha ao menos uma assinatura")
    .max(200),
  ano: z.number().int().min(2000).max(2100),
  meses: z
    .array(z.number().int().min(1).max(12))
    .min(1, "Escolha ao menos um mês")
    .max(12),
  categoriaId: z.number().int().positive("Escolha a categoria"),
  formaPagamento: z.enum(FORMAS_PAGAMENTO),
});

/**
 * Cria um lançamento (despesa, não pago) por assinatura e mês escolhidos, na
 * data do vencimento. Meses já lançados da mesma assinatura são ignorados.
 */
export async function lancarAssinaturas(
  userId: string,
  input: LancamentoAssinaturasEntrada,
) {
  // Depois da resposta: avisa pelo WhatsApp se alguma meta estourou.
  agendarAvisoMetas(userId);
  const d = lancamentoSchema.parse(input);
  const cat = await categoriaDoUsuario(userId, d.categoriaId);
  if (cat.tipo !== "despesa")
    throw new ErroDeUsuario("Escolha uma categoria de despesa");
  const ids = [...new Set(d.ids)];
  const meses = [...new Set(d.meses)].sort((a, b) => a - b);
  const assinaturas = await db
    .select()
    .from(assinatura)
    .where(and(eq(assinatura.userId, userId), inArray(assinatura.id, ids)));
  if (assinaturas.length !== ids.length)
    throw new ErroDeUsuario("Assinatura não encontrada");

  const competencias = meses.map(
    (m) => `${d.ano}-${String(m).padStart(2, "0")}-01`,
  );
  const existentes = await db
    .select({
      assinaturaId: lancamento.assinaturaId,
      competencia: lancamento.competencia,
    })
    .from(lancamento)
    .where(
      and(
        eq(lancamento.userId, userId),
        inArray(lancamento.assinaturaId, ids),
        inArray(lancamento.competencia, competencias),
      ),
    );
  const jaLancado = new Set(
    existentes.map((e) => `${e.assinaturaId}:${e.competencia}`),
  );

  const novos = assinaturas.flatMap((a) =>
    meses.flatMap((m, i) =>
      jaLancado.has(`${a.id}:${competencias[i]}`)
        ? []
        : [
            {
              userId,
              categoriaId: cat.id,
              descricao: a.descricao,
              valorCentavos: a.valorCentavos,
              data: vencimentoNoMes(a.diaVencimento, d.ano, m),
              competencia: competencias[i],
              pago: false,
              // Cobrada num cartão: sempre lançada no cartão.
              formaPagamento: a.cartaoId ? "cartao" : d.formaPagamento,
              assinaturaId: a.id,
            },
          ],
    ),
  );
  if (novos.length) await db.insert(lancamento).values(novos);
  return {
    criados: novos.length,
    ignorados: assinaturas.length * meses.length - novos.length,
  };
}
