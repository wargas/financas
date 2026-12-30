// Período do fluxo de caixa: um intervalo de datas (de/até, inclusivo). Sem filtro,
// o mês atual, do dia 1º ao último dia.
import { diaValido, hojeISO, mesValido } from "../datas";
import { periodoDoMes, type Periodo } from "../periodo";
import type { FiltroCaixaPor } from "./tipos";

export * from "../periodo";

export const periodoPadrao = () => periodoDoMes(hojeISO().slice(0, 7));

/**
 * Lê `de`/`ate` da URL (invertidos, troca). Sem eles, aceita o antigo `mes`
 * (os links de outras telas usam) e, sem nada, o mês atual.
 */
export function lerPeriodo(sp: {
  de?: unknown;
  ate?: unknown;
  mes?: unknown;
}): Periodo {
  const de = diaValido(sp.de);
  const ate = diaValido(sp.ate);
  if (de && ate) return de <= ate ? { de, ate } : { de: ate, ate: de };
  const mes = mesValido(sp.mes);
  return mes ? periodoDoMes(mes) : periodoPadrao();
}

/** Por padrão filtra pelo mês de competência; `?por=data`, pela data. */
export function lerFiltroPor(sp: { por?: unknown }): FiltroCaixaPor {
  return sp.por === "data" ? "data" : "competencia";
}

/** Por competência o período vale por meses inteiros: do 1º dia do primeiro ao último do último. */
export function emMesesInteiros(p: Periodo): Periodo {
  return {
    de: `${p.de.slice(0, 7)}-01`,
    ate: periodoDoMes(p.ate.slice(0, 7)).ate,
  };
}

/** Conta filtrada na URL (`?conta=<id do Despezzas>`); sem ela, todas. */
export function lerConta(sp: { conta?: unknown }): string | null {
  return typeof sp.conta === "string" && /^[\w-]{1,64}$/.test(sp.conta)
    ? sp.conta
    : null;
}

/**
 * URL do caixa no período, filtro e conta (o mês atual, por competência, em
 * todas as contas, fica sem parâmetros).
 */
export function urlPeriodo(
  p: Periodo,
  por: FiltroCaixaPor = "competencia",
  conta: string | null = null,
) {
  const padrao = periodoPadrao();
  const params = new URLSearchParams();
  if (p.de !== padrao.de || p.ate !== padrao.ate) {
    params.set("de", p.de);
    params.set("ate", p.ate);
  }
  if (por === "data") params.set("por", "data");
  if (conta) params.set("conta", conta);
  const qs = params.toString();
  return qs ? `/caixa?${qs}` : "/caixa";
}
