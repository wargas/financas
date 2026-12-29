import "server-only";

import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { assinatura } from "@/lib/db/schema";
import { hojeISO } from "@/lib/datas";
import {
  assinaturaDaCobranca,
  type Cobranca,
} from "@/lib/assinaturas/cobranca";
import { cobrancasDoEspelho } from "@/lib/assinaturas/cobrancas";

/** O que a importação precisa de um item para reconhecer a assinatura. */
type ItemCobranca = {
  chave: string;
  titulo: string;
  data: string;
  valor: number;
  tipo: string;
  formaPagamento: string;
  origemId: string | null;
  parcela: string | null;
  natureza: string;
};

export type AssinaturaDoItem = {
  assinaturaId: number;
  descricao: string;
  /** Competência ("YYYY-MM") do vencimento a que a cobrança corresponde. */
  competencia: string;
};

const comoCobranca = (i: ItemCobranca): Cobranca => ({
  data: i.data,
  titulo: i.titulo,
  valorCentavos: Math.round(i.valor * 100),
  cartaoId: i.formaPagamento === "cartao" ? i.origemId : null,
});

/**
 * Itens do Despezzas que são cobrança de uma assinatura (chave → assinatura),
 * pelo mesmo reconhecimento da última cobrança na página de Assinaturas.
 * Parcelas, transferências e pagamentos de fatura ficam de fora.
 */
export async function assinaturasDosItens(
  userId: string,
  itens: ItemCobranca[],
): Promise<Map<string, AssinaturaDoItem>> {
  const r = new Map<string, AssinaturaDoItem>();
  const candidatos = itens.filter(
    (i) => i.tipo === "despesa" && !i.parcela && i.natureza === "normal",
  );
  if (!candidatos.length) return r;
  const assinaturas = await db
    .select()
    .from(assinatura)
    .where(eq(assinatura.userId, userId));
  if (!assinaturas.length) return r;

  // Histórico do espelho (para aprender o título) mais os próprios itens, que
  // podem ser projetados no futuro ou ainda não estar no espelho.
  const ate = candidatos.reduce((m, i) => (i.data > m ? i.data : m), hojeISO());
  const historico = await cobrancasDoEspelho(userId, ate);
  const vistas = new Set(
    historico.map(
      (c) => `${c.data}|${c.valorCentavos}|${c.cartaoId}|${c.titulo}`,
    ),
  );
  for (const i of candidatos) {
    const c = comoCobranca(i);
    const k = `${c.data}|${c.valorCentavos}|${c.cartaoId}|${c.titulo}`;
    if (!vistas.has(k)) {
      vistas.add(k);
      historico.push(c);
    }
  }

  for (const i of candidatos) {
    const achada = assinaturaDaCobranca(
      assinaturas,
      comoCobranca(i),
      historico,
    );
    if (achada)
      r.set(i.chave, {
        assinaturaId: achada.assinatura.id,
        descricao: achada.assinatura.descricao,
        competencia: achada.vencimento.slice(0, 7),
      });
  }
  return r;
}
