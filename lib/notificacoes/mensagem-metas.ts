// Texto do aviso de meta estourada (sem banco, para testar).

import { formatarCompetencia } from "@/lib/datas";
import { formatarBRL } from "@/lib/format";

export type MetaEstourada = {
  categoria: string;
  mes: string; // YYYY-MM
  /** Em reais. */
  lancado: number;
  meta: number;
};

/** Uma mensagem com todas as metas estouradas, agrupadas por mês; `link` leva ao painel. */
export function mensagemMetasEstouradas(
  estouradas: MetaEstourada[],
  link: (mes: string) => string | null,
) {
  const titulo =
    estouradas.length === 1
      ? "*Meta estourada*"
      : `*${estouradas.length} metas estouradas*`;
  const meses = [...new Set(estouradas.map((e) => e.mes))].sort();
  const blocos = meses.map((mes) => {
    const linhas = estouradas
      .filter((e) => e.mes === mes)
      .sort((a, b) => b.lancado - b.meta - (a.lancado - a.meta))
      .map((e) => {
        const pct = Math.round((e.lancado / e.meta) * 100);
        return `• *${e.categoria}*: ${formatarBRL(e.lancado)} de ${formatarBRL(e.meta)} (${pct}%), ${formatarBRL(e.lancado - e.meta)} acima`;
      });
    return [`_${formatarCompetencia(mes)}_`, ...linhas, link(mes)]
      .filter(Boolean)
      .join("\n");
  });
  return [titulo, ...blocos].join("\n\n");
}
