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
 * Valor de cada parcela (em centavos, na ordem das parcelas) de uma compra de
 * `totalCentavos` em `n` vezes, como os bancos fazem: todas com o total dividido
 * por `n` (truncado) e a sobra inteira na parcela 1 (ex.: 729,89 em 10x → 73,07 +
 * nove de 72,98). A soma é sempre o total, inclusive em valores negativos.
 *
 * É a única regra de divisão do app: com parcelas antecipadas ou adiadas, o valor
 * de cada uma vem do número dela e só depois é somado por fatura.
 */
export function dividirValor(totalCentavos: number, n: number) {
  if (!Number.isInteger(totalCentavos))
    throw new RangeError("O total deve estar em centavos inteiros");
  if (!Number.isInteger(n) || n < 0)
    throw new RangeError("Número de parcelas inválido");
  if (n === 0) return [];
  const base = Math.trunc(totalCentavos / n);
  const sobra = totalCentavos - base * n;
  return Array.from({ length: n }, (_, i) => (i === 0 ? base + sobra : base));
}

/**
 * Soma por fatura (YYYY-MM) das parcelas de uma compra: `faturas` é a fatura de
 * cada parcela, em ordem (pode repetir mês).
 */
export function somarPorFatura(totalCentavos: number, faturas: string[]) {
  const partes = dividirValor(totalCentavos, faturas.length);
  const r = new Map<string, number>();
  faturas.forEach((f, i) => r.set(f, (r.get(f) ?? 0) + partes[i]));
  return r;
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
