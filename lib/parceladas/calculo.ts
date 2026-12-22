import { chaveMes, deslocarMes, lerMes } from "@/lib/datas";

/** Mês ("YYYY-MM") da última parcela. */
export function ultimaParcela(primeira: string, quantidade: number) {
  return chaveMes(deslocarMes(lerMes(primeira), quantidade - 1));
}

const indice = (mes: string) => {
  const { ano, mes: m } = lerMes(mes);
  return ano * 12 + m - 1;
};

export type SituacaoParcelada =
  | { tipo: "a_comecar"; meses: number }
  | { tipo: "em_andamento"; atual: number }
  | { tipo: "finalizada" };

/**
 * Situação no mês `mes` ("YYYY-MM"). As parcelas de meses anteriores contam como
 * pagas; a do mês e as seguintes, como restantes.
 */
export function situacaoNoMes(
  primeira: string,
  quantidade: number,
  mes: string,
) {
  const k = indice(mes) - indice(primeira) + 1; // nº da parcela do mês
  const pagas = Math.min(Math.max(k - 1, 0), quantidade);
  const situacao: SituacaoParcelada =
    k < 1
      ? { tipo: "a_comecar", meses: 1 - k }
      : k > quantidade
        ? { tipo: "finalizada" }
        : { tipo: "em_andamento", atual: k };
  return { situacao, pagas, restantes: quantidade - pagas };
}
