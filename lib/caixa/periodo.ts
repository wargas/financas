// Período do fluxo de caixa: um intervalo de datas (de/até, inclusivo). Sem filtro,
// o mês atual, do dia 1º ao último dia.
import {
  chaveMes,
  deslocarMes,
  diaValido,
  formatarCompetencia,
  formatarData,
  hojeISO,
  intervaloDoMes,
  lerMes,
  mesValido,
  nomeMes,
  somarDiasISO,
} from "@/lib/datas";

export type Periodo = {
  /** "YYYY-MM-DD", inclusivo. */
  de: string;
  /** "YYYY-MM-DD", inclusivo. */
  ate: string;
};

/** Do dia 1º ao último dia do mês "YYYY-MM". */
export function periodoDoMes(mes: string): Periodo {
  const { inicio, fim } = intervaloDoMes(lerMes(mes));
  return { de: inicio, ate: somarDiasISO(fim, -1) };
}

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

/** "YYYY-MM" quando o período é exatamente um mês inteiro; senão null. */
export function mesInteiro({ de, ate }: Periodo): string | null {
  const mes = de.slice(0, 7);
  const p = periodoDoMes(mes);
  return p.de === de && p.ate === ate ? mes : null;
}

/**
 * Quantos meses inteiros o período cobre (do dia 1º de um mês ao último dia de
 * outro); null quando começa ou termina no meio de um mês.
 */
export function mesesInteiros({ de, ate }: Periodo): number | null {
  if (!de.endsWith("-01") || periodoDoMes(ate.slice(0, 7)).ate !== ate)
    return null;
  const [a1, m1] = de.split("-").map(Number);
  const [a2, m2] = ate.split("-").map(Number);
  return (a2 - a1) * 12 + (m2 - m1) + 1;
}

const dias = ({ de, ate }: Periodo) =>
  Math.round(
    (Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) /
      86_400_000,
  ) + 1;

/**
 * Período anterior (n = -1) ou seguinte (n = 1). Meses inteiros andam de tantos
 * meses quantos cobrem (um mês, um semestre, um ano); os outros intervalos andam
 * o próprio tamanho em dias, colados ao atual.
 */
export function deslocarPeriodo(p: Periodo, n: number): Periodo {
  const meses = mesesInteiros(p);
  if (meses) {
    const inicio = deslocarMes(lerMes(p.de.slice(0, 7)), meses * n);
    return {
      de: `${chaveMes(inicio)}-01`,
      ate: periodoDoMes(chaveMes(deslocarMes(inicio, meses - 1))).ate,
    };
  }
  const passo = dias(p) * n;
  return { de: somarDiasISO(p.de, passo), ate: somarDiasISO(p.ate, passo) };
}

/**
 * "Dezembro de 2026" para um mês inteiro, "2026" para um ano inteiro; senão
 * "01/12/2026 a 15/12/2026".
 */
export function rotuloPeriodo(p: Periodo) {
  const mes = mesInteiro(p);
  if (mes) return nomeMes(lerMes(mes));
  const ano = p.de.slice(0, 4);
  if (p.de === `${ano}-01-01` && p.ate === `${ano}-12-31`) return ano;
  return `${formatarData(p.de)} a ${formatarData(p.ate)}`;
}

/** Versão curta do rótulo, para o celular ("dez/2026", "2026", "01/12–15/12/26"). */
export function rotuloCurtoPeriodo(p: Periodo) {
  const mes = mesInteiro(p);
  if (mes) return formatarCompetencia(mes);
  const longo = rotuloPeriodo(p);
  if (!longo.includes(" a ")) return longo;
  const curta = (iso: string) => formatarData(iso).slice(0, 5);
  return p.de.slice(0, 4) === p.ate.slice(0, 4)
    ? `${curta(p.de)}–${curta(p.ate)}/${p.ate.slice(2, 4)}`
    : `${formatarData(p.de)}–${formatarData(p.ate)}`;
}

/** Atalhos do seletor, a partir de hoje. A semana vai de domingo a sábado, como no calendário. */
export function atalhosPeriodo(hoje = hojeISO()) {
  const mesAtual = lerMes(hoje.slice(0, 7));
  const [a, m, d] = hoje.split("-").map(Number);
  const diaSemana = new Date(Date.UTC(a, m - 1, d)).getUTCDay();
  const domingo = somarDiasISO(hoje, -diaSemana);
  return [
    {
      rotulo: "Esta semana",
      periodo: { de: domingo, ate: somarDiasISO(domingo, 6) },
    },
    { rotulo: "Mês atual", periodo: periodoDoMes(hoje.slice(0, 7)) },
    {
      rotulo: "Mês passado",
      periodo: periodoDoMes(chaveMes(deslocarMes(mesAtual, -1))),
    },
    {
      rotulo: "Últimos 6 meses",
      periodo: {
        de: `${chaveMes(deslocarMes(mesAtual, -5))}-01`,
        ate: periodoDoMes(hoje.slice(0, 7)).ate,
      },
    },
    { rotulo: "Ano atual", periodo: { de: `${a}-01-01`, ate: `${a}-12-31` } },
  ] satisfies { rotulo: string; periodo: Periodo }[];
}

/** URL do caixa no período (o mês atual fica sem parâmetros). */
export function urlPeriodo(p: Periodo) {
  const padrao = periodoPadrao();
  if (p.de === padrao.de && p.ate === padrao.ate) return "/caixa";
  return `/caixa?de=${p.de}&ate=${p.ate}`;
}
