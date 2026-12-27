// Ciclo da fatura do cartão: em qual fatura (mês de vencimento) entra uma compra.
// Sem "server-only": o formulário de lançamento também usa.

import { somarMesesISO } from "@/lib/datas";

export type CicloCartao = { diaFechamento: number; diaVencimento: number };

/**
 * Mês (YYYY-MM, o do vencimento) da fatura em que entra uma compra feita em `data`
 * (YYYY-MM-DD): fecha no dia de fechamento do mês da compra, ou do seguinte se a
 * compra foi no dia do fechamento ou depois; vence no mesmo mês do fechamento se o
 * dia do vencimento vier depois, senão no seguinte.
 */
export function mesDaFatura(data: string, cartao: CicloCartao) {
  const dia = Number(data.slice(8, 10));
  const fechamento =
    dia < cartao.diaFechamento
      ? data
      : somarMesesISO(`${data.slice(0, 7)}-01`, 1);
  const vencimento =
    cartao.diaVencimento > cartao.diaFechamento
      ? fechamento
      : somarMesesISO(`${fechamento.slice(0, 7)}-01`, 1);
  return vencimento.slice(0, 7);
}

/** Soma `n` meses a um mês YYYY-MM. */
export const somarMesesFatura = (mes: string, n: number) =>
  somarMesesISO(`${mes}-01`, n).slice(0, 7);

/**
 * Fatura sugerida para uma compra nova no cartão: a do ciclo da data, mas nunca
 * antes da fatura aberta (uma fatura já fechada não recebe compra nova; o banco às
 * vezes fecha antes do dia cadastrado). Sem o ciclo, a fatura aberta.
 */
export function faturaSugerida(
  data: string,
  cartao: { ciclo?: CicloCartao | null; faturaAberta?: string | null },
) {
  const doCiclo = cartao.ciclo ? mesDaFatura(data, cartao.ciclo) : null;
  const aberta = cartao.faturaAberta ?? null;
  if (doCiclo && aberta) return doCiclo > aberta ? doCiclo : aberta;
  return doCiclo ?? aberta;
}

/**
 * Divide `totalCentavos` em `n` partes iguais; os centavos que sobram vão para as
 * primeiras (ex.: 100,00 em 3 → 33,34 + 33,33 + 33,33).
 */
export function dividirValor(totalCentavos: number, n: number) {
  const base = Math.floor(totalCentavos / n);
  const resto = totalCentavos - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < resto ? 1 : 0));
}

/** As faturas deslocadas `n` meses (para as parcelas seguintes de uma série). */
export const deslocarFaturas = (faturas: string[], n: number) =>
  faturas.map((f) => somarMesesFatura(f, n));

/** `n` faturas seguidas a partir de `primeira` (YYYY-MM). */
export const faturasSeguidas = (primeira: string, n: number) =>
  Array.from({ length: n }, (_, i) => somarMesesFatura(primeira, i));

/** "parcela 2/3", "parcelas 9 e 10/10", "parcelas 7, 8 e 9/10". */
export function rotuloParcelas(parcelas: number[], total: number) {
  if (parcelas.length === 1) return `parcela ${parcelas[0]}/${total}`;
  const lista = `${parcelas.slice(0, -1).join(", ")} e ${parcelas.at(-1)}`;
  return `parcelas ${lista}/${total}`;
}
