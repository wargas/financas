"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { mesValido } from "@financas/core/datas";
import { ErroDeUsuario, executar } from "@/lib/resultado";
import { requireUser } from "@/lib/session";
import * as caixa from "@financas/core/faturas/caixa";
import { deslocarParcelas, moverParcelas } from "@financas/core/faturas/vinculo";
import {
  atualizarFatura as atualizarUma,
  comprasDaFatura,
  faturasRecentes,
} from "@financas/core/faturas/despezzas";

/** Consulta de novo no Despezzas os cartões e as faturas recentes e guarda o resultado. */
export async function atualizarFaturas() {
  return executar(async () => {
    const user = await requireUser();
    const r = await faturasRecentes(user.id, { atualizar: true });
    refresh();
    return { erro: r.erro };
  });
}

/**
 * Lança a fatura no fluxo de caixa, ou atualiza o valor se o pagamento já estiver lá,
 * com o valor do banco ou o apurado no app.
 */
export async function exportarFaturaParaCaixa(
  cartaoId: string,
  mes: string,
  fonte: caixa.FonteValorFatura = "banco",
) {
  return executar(async () => {
    const user = await requireUser();
    const r = await caixa.exportarFaturaParaCaixa(
      user.id,
      cartaoId,
      mes,
      z.enum(["banco", "app"]).parse(fonte),
    );
    refresh();
    return r;
  });
}

/** Consulta de novo no Despezzas uma fatura só (cartão e mês de vencimento). */
export async function atualizarFatura(cartaoId: string, mes: string) {
  return executar(async () => {
    const user = await requireUser();
    const id = z.string().min(1).max(60).parse(cartaoId);
    const m = mesValido(mes);
    if (!m) throw new ErroDeUsuario("Mês inválido");
    const r = await atualizarUma(user.id, id, m);
    refresh();
    return r;
  });
}

/** Compras de uma fatura (cartão e mês de vencimento), consultadas no Despezzas. */
export async function verComprasDaFatura(cartaoId: string, mes: string) {
  return executar(async () => {
    const user = await requireUser();
    const id = z.string().min(1).max(60).parse(cartaoId);
    const m = mesValido(mes);
    if (!m) throw new ErroDeUsuario("Mês inválido");
    return comprasDaFatura(user.id, id, m);
  });
}

/** Antecipa parcelas de uma compra no cartão para uma fatura anterior. */
export async function anteciparParcelas(
  id: number,
  parcelas: number[],
  fatura: string,
) {
  return executar(async () => {
    const user = await requireUser();
    const r = await moverParcelas(
      user.id,
      { id, parcelas, fatura },
      { sentido: "antecipar" },
    );
    refresh();
    return r;
  });
}

/** Adia parcelas de uma compra no cartão para uma fatura seguinte. */
export async function adiarParcelas(
  id: number,
  parcelas: number[],
  fatura: string,
) {
  return executar(async () => {
    const user = await requireUser();
    const r = await moverParcelas(
      user.id,
      { id, parcelas, fatura },
      { sentido: "adiar" },
    );
    refresh();
    return r;
  });
}

/** Desloca uma parcela e as seguintes da compra `meses` faturas (positivo = para frente). */
export async function deslocarParcelasDaCompra(
  id: number,
  aPartirDe: number,
  meses: number,
) {
  return executar(async () => {
    const user = await requireUser();
    const r = await deslocarParcelas(user.id, { id, aPartirDe, meses });
    refresh();
    return r;
  });
}
