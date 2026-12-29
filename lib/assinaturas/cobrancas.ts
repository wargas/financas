import "server-only";

import { and, eq, gte, lte } from "drizzle-orm";
import { db } from "@/lib/db";
import { despezzasEspelhoTransacao } from "@/lib/db/schema";
import { hojeISO, somarDiasISO } from "@/lib/datas";
import type { DespezzasTransacao } from "@/lib/despezzas";
import { assinaturasDoUsuario } from "./queries";
import { ultimaCobranca, valorMudou, type Cobranca } from "./cobranca";
import type { UltimaCobranca } from "./tipos";

/** Histórico olhado para aprender o título da cobrança de cada assinatura. */
const DIAS_HISTORICO = 400;

/** Despesas do espelho do Despezzas até hoje que podem ser cobrança de assinatura. */
export async function cobrancasDoEspelho(
  userId: string,
  hoje = hojeISO(),
): Promise<Cobranca[]> {
  const t = despezzasEspelhoTransacao;
  const linhas = await db
    .select({
      data: t.data,
      titulo: t.titulo,
      cartaoId: t.cartaoId,
      dados: t.dados,
    })
    .from(t)
    .where(
      and(
        eq(t.userId, userId),
        gte(t.data, somarDiasISO(hoje, -DIAS_HISTORICO)),
        lte(t.data, hoje),
      ),
    );
  return linhas.flatMap((l) => {
    const d = l.dados as DespezzasTransacao;
    return d.is_expense &&
      !d.is_bill_payment &&
      !d.is_previous_balance &&
      !d.is_hidden_duplicate &&
      d.type !== "TRANSFER"
      ? [
          {
            data: l.data,
            titulo: l.titulo,
            valorCentavos: d.amount,
            cartaoId: l.cartaoId,
          },
        ]
      : [];
  });
}

/** Última cobrança reconhecida de cada assinatura (id → cobrança), em reais. */
export async function ultimasCobrancas(
  userId: string,
  hoje = hojeISO(),
): Promise<Record<number, UltimaCobranca>> {
  const [assinaturas, cobrancas] = await Promise.all([
    assinaturasDoUsuario(userId),
    cobrancasDoEspelho(userId, hoje),
  ]);
  const r: Record<number, UltimaCobranca> = {};
  for (const a of assinaturas) {
    const valorCentavos = Math.round(a.valor * 100);
    const c = ultimaCobranca(
      { ...a, valorCentavos, cartaoId: a.cartao?.id ?? null },
      cobrancas,
      hoje,
    );
    if (c)
      r[a.id] = {
        data: c.data,
        vencimento: c.vencimento,
        valor: c.valorCentavos / 100,
        titulo: c.titulo,
        outroValor: valorMudou(valorCentavos, c.valorCentavos),
      };
  }
  return r;
}
