import { chaveMes, deslocarMes, lerMes } from "@/lib/datas";

const indice = (mes: string) => {
  const { ano, mes: m } = lerMes(mes);
  return ano * 12 + m - 1;
};

export type Parcela = {
  numero: number;
  /** Mês (fatura) da parcela, "YYYY-MM". */
  mes: string;
  /** Meses em relação ao mês original (0 = no mês original). */
  deslocamento: number;
  /** Marcada como paga pelo usuário. */
  marcada: boolean;
};

/** Parcelas com o mês de cada uma, já com os ajustes. */
export function parcelasDa(
  primeira: string,
  quantidade: number,
  ajustes: Record<number, number> = {},
  marcadas: number[] = [],
): Parcela[] {
  const base = lerMes(primeira);
  const pagas = new Set(marcadas);
  return Array.from({ length: quantidade }, (_, i) => {
    const deslocamento = ajustes[i + 1] ?? 0;
    return {
      numero: i + 1,
      mes: chaveMes(deslocarMes(base, i + deslocamento)),
      deslocamento,
      marcada: pagas.has(i + 1),
    };
  });
}

export type SituacaoParcelada =
  | { tipo: "a_comecar"; meses: number }
  | { tipo: "em_andamento"; noMes: number[] }
  | { tipo: "finalizada" };

/**
 * Situação no mês `mes` ("YYYY-MM"). Parcelas de meses anteriores e as
 * marcadas contam como pagas; as outras, do mês em diante, como restantes.
 * `noMes` traz só as parcelas do mês ainda não pagas.
 */
export function resumoNoMes(
  primeira: string,
  quantidade: number,
  ajustes: Record<number, number>,
  mes: string,
  marcadas: number[] = [],
) {
  const parcelas = parcelasDa(primeira, quantidade, ajustes, marcadas);
  const meses = parcelas.map((p) => p.mes).sort();
  const inicio = meses[0];
  const fim = meses.at(-1)!;
  const pagas = parcelas.filter((p) => p.marcada || p.mes < mes).length;
  const noMes = parcelas
    .filter((p) => !p.marcada && p.mes === mes)
    .map((p) => p.numero);
  const situacao: SituacaoParcelada =
    pagas === quantidade
      ? { tipo: "finalizada" }
      : inicio > mes && !pagas
        ? { tipo: "a_comecar", meses: indice(inicio) - indice(mes) }
        : { tipo: "em_andamento", noMes };
  return {
    parcelas,
    inicio,
    fim,
    pagas,
    noMes,
    restantes: quantidade - pagas,
    situacao,
  };
}

/** "4/10", "4 e 5/10" ou, sem parcela no mês, "3 de 10 pagas". */
export function rotuloParcelas(
  noMes: number[],
  pagas: number,
  quantidade: number,
) {
  if (!noMes.length) return `${pagas} de ${quantidade} pagas`;
  const nums =
    noMes.length === 1
      ? String(noMes[0])
      : `${noMes.slice(0, -1).join(", ")} e ${noMes.at(-1)}`;
  return `${nums}/${quantidade}`;
}
