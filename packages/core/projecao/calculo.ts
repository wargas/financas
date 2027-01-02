// Cálculo da projeção, sem banco: a partir do saldo de hoje, soma dia a dia os
// eventos futuros. Valores em centavos aqui dentro; o resultado sai em reais.

import { somarDiasISO } from "../datas";
import type { DiaProjecao, MesProjecao } from "./tipos";

export type EventoProjecao = {
  data: string; // YYYY-MM-DD, depois de hoje
  /** Centavos com sinal: positivo entra, negativo sai. */
  valor: number;
  /** Fatura projetada (fora do caixa), para separar no resumo do mês. */
  fatura: boolean;
  /** O que é (para explicar o que derruba o saldo). */
  descricao?: string;
};

/** Saída que pesa no caminho até o menor saldo. */
export type SaidaRelevante = {
  data: string;
  descricao: string;
  /** Em reais, positivo. */
  valor: number;
  fatura: boolean;
};

/** Quantas saídas o resumo do menor saldo mostra. */
const MAIORES_SAIDAS = 5;

/**
 * Saldo dia a dia de `hoje` a `ate` (inclusive), o resumo de cada mês do período e
 * o dia de menor saldo depois de hoje. Eventos até hoje ou depois de `ate` ficam
 * de fora (o saldo de hoje já tem tudo até hoje).
 */
export function projetarSaldo({
  hoje,
  ate,
  saldoHoje,
  eventos,
}: {
  hoje: string;
  ate: string;
  /** Em reais. */
  saldoHoje: number;
  eventos: EventoProjecao[];
}) {
  const porDia = new Map<string, EventoProjecao[]>();
  for (const e of eventos) {
    if (e.data <= hoje || e.data > ate) continue;
    porDia.set(e.data, [...(porDia.get(e.data) ?? []), e]);
  }

  let saldo = Math.round(saldoHoje * 100);
  let minimo: { data: string; saldo: number } | null = null;
  const dias: DiaProjecao[] = [];
  const meses = new Map<string, MesProjecao>();
  const mesDe = (mes: string) => {
    let m = meses.get(mes);
    if (!m) {
      m = {
        mes,
        entradas: 0,
        saidas: 0,
        faturas: 0,
        saldoFinal: 0,
        menorSaldo: Number.POSITIVE_INFINITY,
      };
      meses.set(mes, m);
    }
    return m;
  };

  for (let dia = hoje; dia <= ate; dia = somarDiasISO(dia, 1)) {
    const m = mesDe(dia.slice(0, 7));
    let entradas = 0;
    let saidas = 0;
    for (const e of porDia.get(dia) ?? []) {
      saldo += e.valor;
      if (e.valor >= 0) {
        entradas += e.valor;
        m.entradas += e.valor;
      } else {
        saidas -= e.valor;
        if (e.fatura) m.faturas -= e.valor;
        else m.saidas -= e.valor;
      }
    }
    m.saldoFinal = saldo;
    m.menorSaldo = Math.min(m.menorSaldo, saldo);
    dias.push({
      dia,
      entradas: entradas / 100,
      saidas: saidas / 100,
      saldo: saldo / 100,
    });
    if (dia > hoje && porDia.has(dia) && (!minimo || saldo < minimo.saldo))
      minimo = { data: dia, saldo };
  }

  // As maiores saídas de amanhã até o dia do menor saldo: o que o derruba.
  const maioresSaidas: SaidaRelevante[] = minimo
    ? [...porDia.entries()]
        .filter(([dia]) => dia <= minimo!.data)
        .flatMap(([dia, es]) =>
          es
            .filter((e) => e.valor < 0)
            .map((e) => ({
              data: dia,
              descricao: e.descricao ?? (e.fatura ? "Fatura" : "Saída"),
              valor: -e.valor / 100,
              fatura: e.fatura,
            })),
        )
        .sort((a, b) => b.valor - a.valor)
        .slice(0, MAIORES_SAIDAS)
    : [];

  return {
    dias,
    porMes: [...meses.values()].map((m) => ({
      mes: m.mes,
      entradas: m.entradas / 100,
      saidas: m.saidas / 100,
      faturas: m.faturas / 100,
      saldoFinal: m.saldoFinal / 100,
      menorSaldo: m.menorSaldo / 100,
    })),
    maioresSaidas,
    minimo: minimo && { data: minimo.data, saldo: minimo.saldo / 100 },
    saldoFinal: saldo / 100,
  };
}

/** Valor de uma fatura na projeção: o maior entre o estimado no app e o que falta no banco. */
export function valorDaFatura(estimado: number, banco: number | null) {
  return banco !== null && banco > estimado
    ? { valor: banco, fonte: "banco" as const }
    : { valor: estimado, fonte: "app" as const };
}
