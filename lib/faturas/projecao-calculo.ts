// Projeção do valor de uma fatura aberta no fechamento (sem banco, para testar).
// Valores em centavos aqui dentro.

import { diasEntre } from "@/lib/assinaturas/calculo";
import { somarMesesISO } from "@/lib/datas";

export type EntradaProjecaoFatura = {
  hoje: string; // YYYY-MM-DD
  /** Dia em que a fatura fecha. */
  fechamento: string;
  /** Soma das compras no app nesta fatura. */
  noApp: number;
  /** Valor da fatura no banco hoje (null = sem a fatura guardada). */
  banco: number | null;
  /** Compras à vista de cada uma das faturas anteriores (as que houver). */
  aVistaAnteriores: number[];
  /** Assinaturas do cartão ainda fora das faturas que vencem até o fechamento. */
  assinaturas: number;
};

/**
 * Já na fatura (o maior entre o app e o banco) + assinaturas a cobrar + a média
 * das compras à vista das faturas anteriores, na proporção dos dias do ciclo que
 * ainda faltam até o fechamento.
 */
export function projetarFatura(e: EntradaProjecaoFatura) {
  const atual = e.banco !== null && e.banco > e.noApp ? e.banco : e.noApp;
  const fonte = e.banco !== null && e.banco > e.noApp ? "banco" : "app";
  const inicio = somarMesesISO(e.fechamento, -1);
  const diasCiclo = Math.max(diasEntre(inicio, e.fechamento), 1);
  const diasRestantes = Math.min(
    Math.max(diasEntre(e.hoje, e.fechamento), 0),
    diasCiclo,
  );
  const anteriores = e.aVistaAnteriores.filter((v) => v > 0);
  const mediaAVista = anteriores.length
    ? Math.round(anteriores.reduce((s, v) => s + v, 0) / anteriores.length)
    : 0;
  const aVistaEstimado = Math.round((mediaAVista * diasRestantes) / diasCiclo);
  return {
    atual,
    fonte: fonte as "app" | "banco",
    assinaturas: e.assinaturas,
    mediaAVista,
    aVistaEstimado,
    diasRestantes,
    diasCiclo,
    projetada: atual + e.assinaturas + aVistaEstimado,
  };
}
