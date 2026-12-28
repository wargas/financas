import "server-only";

import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { lancamento, lancamentoFatura } from "@/lib/db/schema";
import { ErroDeUsuario } from "@/lib/resultado";
import { dividirValor, faturasSeguidas, somarMesesFatura } from "./ciclo";

// Faturas do cartão em que cada lançamento entra (lancamento_fatura): uma linha por
// parcela, com o valor do lançamento dividido entre elas por dividirValor (a sobra
// de centavos vai na parcela 1).

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Substitui as faturas dos lançamentos. `faturas` (YYYY-MM) traz a fatura de cada
 * parcela, em ordem (a 1ª é a da parcela 1); um mês pode repetir (parcelas
 * antecipadas). Vazio ou null = nenhuma. O valor (centavos) é dividido por dividirValor
 * entre as parcelas.
 */
export async function gravarFaturas(
  tx: Tx | typeof db,
  itens: {
    lancamentoId: number;
    faturas: string[] | null;
    valorCentavos: number;
  }[],
) {
  if (!itens.length) return;
  await tx.delete(lancamentoFatura).where(
    inArray(
      lancamentoFatura.lancamentoId,
      itens.map((i) => i.lancamentoId),
    ),
  );
  const linhas = itens.flatMap(({ lancamentoId, faturas, valorCentavos }) => {
    const meses = faturas ?? [];
    const partes = dividirValor(valorCentavos, meses.length);
    return meses.map((mes, i) => ({
      lancamentoId,
      faturaMes: `${mes}-01`,
      valorCentavos: partes[i],
      parcela: i + 1,
      totalParcelas: meses.length,
    }));
  });
  for (let i = 0; i < linhas.length; i += 1000)
    await tx.insert(lancamentoFatura).values(linhas.slice(i, i + 1000));
}

/** Fatura (YYYY-MM) de cada parcela de um lançamento, na ordem das parcelas. */
export async function faturasDoLancamento(
  tx: Tx | typeof db,
  lancamentoId: number,
) {
  const rows = await tx
    .select({ mes: lancamentoFatura.faturaMes })
    .from(lancamentoFatura)
    .where(eq(lancamentoFatura.lancamentoId, lancamentoId))
    .orderBy(asc(lancamentoFatura.parcela));
  return rows.map((r) => r.mes.slice(0, 7));
}

export type AlteracaoFaturas = {
  id: number;
  /** Faturas (YYYY-MM); ou `primeira` + `parcelas` para N faturas seguidas. */
  faturas?: string[];
  primeira?: string;
  parcelas?: number;
};

/**
 * Troca as faturas de compras no cartão (o valor de cada uma é dividido por dividirValor
 * entre as novas faturas). Só lançamentos do usuário, no cartão e com o cartão
 * informado. Devolve a divisão de cada um.
 */
export async function alterarFaturasDasCompras(
  userId: string,
  alteracoes: AlteracaoFaturas[],
) {
  const mes = z.string().regex(/^\d{4}-\d{2}$/, "Fatura inválida (YYYY-MM)");
  const lista = z
    .array(
      z
        .object({
          id: z.number().int().positive(),
          faturas: z.array(mes).min(1).max(48).optional(),
          primeira: mes.optional(),
          parcelas: z.number().int().min(1).max(48).optional(),
        })
        .refine((a) => !!a.faturas !== !!a.primeira, {
          message: "Informe as faturas ou a primeira fatura (com as parcelas)",
        }),
    )
    .min(1, "Informe ao menos uma compra")
    .max(100)
    .parse(alteracoes);
  const ids = [...new Set(lista.map((a) => a.id))];
  if (ids.length !== lista.length)
    throw new ErroDeUsuario("Cada compra pode aparecer uma vez só");

  const linhas = await db
    .select({
      id: lancamento.id,
      descricao: lancamento.descricao,
      valorCentavos: lancamento.valorCentavos,
      forma: lancamento.formaPagamento,
      origemId: lancamento.origemId,
    })
    .from(lancamento)
    .where(and(eq(lancamento.userId, userId), inArray(lancamento.id, ids)));
  const porId = new Map(linhas.map((l) => [l.id, l]));
  const faltam = ids.filter((id) => !porId.has(id));
  if (faltam.length)
    throw new ErroDeUsuario(
      `Lançamentos não encontrados: ${faltam.join(", ")}`,
    );
  const foraDoCartao = linhas.filter(
    (l) => l.forma !== "cartao" || !l.origemId,
  );
  if (foraDoCartao.length)
    throw new ErroDeUsuario(
      `Só compras no cartão (com o cartão informado) têm fatura: ${foraDoCartao.map((l) => l.id).join(", ")}`,
    );

  const itens = lista.map((a) => {
    const l = porId.get(a.id)!;
    const faturas = a.faturas ?? faturasSeguidas(a.primeira!, a.parcelas ?? 1);
    return { lancamentoId: l.id, faturas, valorCentavos: l.valorCentavos };
  });
  await db.transaction((tx) => gravarFaturas(tx, itens));
  return itens.map((i) => {
    const partes = dividirValor(i.valorCentavos, i.faturas.length);
    return {
      id: i.lancamentoId,
      descricao: porId.get(i.lancamentoId)!.descricao,
      valor: i.valorCentavos / 100,
      faturas: i.faturas.map((mes, k) => ({
        mes,
        valor: partes[k] / 100,
        parcela: `${k + 1}/${i.faturas.length}`,
      })),
    };
  });
}

/**
 * Move parcelas de uma compra no cartão para outra fatura (YYYY-MM), por exemplo
 * antecipando as últimas para a fatura atual. Os valores das parcelas não mudam.
 * Com `soAntecipar`, só vale para uma fatura anterior à de cada parcela. Devolve a
 * fatura de cada parcela depois da mudança.
 */
export async function moverParcelas(
  userId: string,
  entrada: { id: number; parcelas: number[]; fatura: string },
  /** "antecipar": só para uma fatura anterior à de cada parcela; "adiar": só para uma posterior. */
  { sentido }: { sentido?: "antecipar" | "adiar" } = {},
) {
  const d = z
    .object({
      id: z.number().int().positive(),
      parcelas: z
        .array(z.number().int().positive())
        .min(1, "Escolha ao menos uma parcela")
        .max(48),
      fatura: z.string().regex(/^\d{4}-\d{2}$/, "Fatura inválida (YYYY-MM)"),
    })
    .parse(entrada);
  const [l] = await db
    .select({
      id: lancamento.id,
      forma: lancamento.formaPagamento,
      origemId: lancamento.origemId,
    })
    .from(lancamento)
    .where(and(eq(lancamento.userId, userId), eq(lancamento.id, d.id)));
  if (!l) throw new ErroDeUsuario("Lançamento não encontrado");
  if (l.forma !== "cartao" || !l.origemId)
    throw new ErroDeUsuario("Só compras no cartão têm parcelas em faturas");

  const atuais = await db
    .select({
      parcela: lancamentoFatura.parcela,
      mes: lancamentoFatura.faturaMes,
      valorCentavos: lancamentoFatura.valorCentavos,
    })
    .from(lancamentoFatura)
    .where(eq(lancamentoFatura.lancamentoId, l.id))
    .orderBy(asc(lancamentoFatura.parcela));
  const pedidas = [...new Set(d.parcelas)];
  const faltam = pedidas.filter((p) => !atuais.some((a) => a.parcela === p));
  if (faltam.length)
    throw new ErroDeUsuario(
      `A compra não tem a parcela ${faltam.join(", ")} (tem ${atuais.length})`,
    );
  const destino = `${d.fatura}-01`;
  if (sentido === "antecipar") {
    const naoAntes = atuais.filter(
      (a) => pedidas.includes(a.parcela) && a.mes <= destino,
    );
    if (naoAntes.length)
      throw new ErroDeUsuario(
        `Antecipar é levar para uma fatura anterior; a parcela ${naoAntes.map((a) => a.parcela).join(", ")} já está nessa fatura ou antes`,
      );
  }
  if (sentido === "adiar") {
    const naoDepois = atuais.filter(
      (a) => pedidas.includes(a.parcela) && a.mes >= destino,
    );
    if (naoDepois.length)
      throw new ErroDeUsuario(
        `Avançar é levar para uma fatura seguinte; a parcela ${naoDepois.map((a) => a.parcela).join(", ")} já está nessa fatura ou depois`,
      );
  }
  await db
    .update(lancamentoFatura)
    .set({ faturaMes: destino })
    .where(
      and(
        eq(lancamentoFatura.lancamentoId, l.id),
        inArray(lancamentoFatura.parcela, pedidas),
      ),
    );
  return {
    id: l.id,
    parcelas: atuais.map((a) => ({
      parcela: `${a.parcela}/${atuais.length}`,
      fatura: pedidas.includes(a.parcela) ? d.fatura : a.mes.slice(0, 7),
      valor: a.valorCentavos / 100,
    })),
  };
}

const indiceMes = (mes: string) =>
  Number(mes.slice(0, 4)) * 12 + Number(mes.slice(5, 7));

/**
 * Desloca uma parcela e todas as seguintes da compra no cartão `meses` faturas
 * (positivo = para frente), ou até a parcela `aPartirDe` chegar à fatura `ate`
 * (só para frente). Cada uma anda o mesmo tanto, mantendo o espaçamento.
 */
export async function deslocarParcelas(
  userId: string,
  entrada: { id: number; aPartirDe: number } & (
    { meses: number; ate?: undefined } | { ate: string; meses?: undefined }
  ),
) {
  const d = z
    .object({
      id: z.number().int().positive(),
      aPartirDe: z.number().int().positive(),
      meses: z
        .number()
        .int()
        .min(-24)
        .max(24)
        .refine((n) => n !== 0, "Informe quantas faturas deslocar")
        .optional(),
      ate: z
        .string()
        .regex(/^\d{4}-\d{2}$/, "Fatura inválida (YYYY-MM)")
        .optional(),
    })
    .refine(
      (x) => (x.meses == null) !== (x.ate == null),
      "Informe meses ou ate",
    )
    .parse(entrada);
  const [l] = await db
    .select({ forma: lancamento.formaPagamento, origemId: lancamento.origemId })
    .from(lancamento)
    .where(and(eq(lancamento.userId, userId), eq(lancamento.id, d.id)));
  if (!l) throw new ErroDeUsuario("Lançamento não encontrado");
  if (l.forma !== "cartao" || !l.origemId)
    throw new ErroDeUsuario("Só compras no cartão têm parcelas em faturas");

  return db.transaction(async (tx) => {
    const atuais = await tx
      .select({
        parcela: lancamentoFatura.parcela,
        mes: lancamentoFatura.faturaMes,
        valorCentavos: lancamentoFatura.valorCentavos,
      })
      .from(lancamentoFatura)
      .where(eq(lancamentoFatura.lancamentoId, d.id))
      .orderBy(asc(lancamentoFatura.parcela));
    const base = atuais.find((a) => a.parcela === d.aPartirDe);
    if (!base)
      throw new ErroDeUsuario(
        `A compra não tem a parcela ${d.aPartirDe} (tem ${atuais.length})`,
      );
    const meses =
      d.meses ?? indiceMes(d.ate!) - indiceMes(base.mes.slice(0, 7));
    if (d.ate && meses <= 0)
      throw new ErroDeUsuario(
        `Avançar é levar para uma fatura seguinte; a parcela ${d.aPartirDe} já está nessa fatura ou depois`,
      );
    const novas = atuais.map((a) => ({
      ...a,
      fatura:
        a.parcela >= d.aPartirDe
          ? somarMesesFatura(a.mes.slice(0, 7), meses)
          : a.mes.slice(0, 7),
    }));
    for (const n of novas)
      if (n.parcela >= d.aPartirDe)
        await tx
          .update(lancamentoFatura)
          .set({ faturaMes: `${n.fatura}-01` })
          .where(
            and(
              eq(lancamentoFatura.lancamentoId, d.id),
              eq(lancamentoFatura.parcela, n.parcela),
            ),
          );
    return {
      id: d.id,
      parcelas: novas.map((n) => ({
        parcela: `${n.parcela}/${novas.length}`,
        fatura: n.fatura,
        valor: n.valorCentavos / 100,
      })),
    };
  });
}
