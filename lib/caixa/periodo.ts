// Período do fluxo de caixa: um intervalo de datas (de/até, inclusivo). Sem filtro,
// o mês atual, do dia 1º ao último dia.
import { diaValido, hojeISO, mesValido } from "@/lib/datas";
import { periodoDoMes, type Periodo } from "@/lib/periodo";

export * from "@/lib/periodo";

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

/** URL do caixa no período (o mês atual fica sem parâmetros). */
export function urlPeriodo(p: Periodo) {
  const padrao = periodoPadrao();
  if (p.de === padrao.de && p.ate === padrao.ate) return "/caixa";
  return `/caixa?de=${p.de}&ate=${p.ate}`;
}
