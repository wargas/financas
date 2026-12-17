import type { TipoCategoria } from "@/lib/db/schema";

export const MESES = [
  "Jan", "Fev", "Mar", "Abr", "Mai", "Jun",
  "Jul", "Ago", "Set", "Out", "Nov", "Dez",
] as const;

// Uma linha do grid: categoria + valores planejados (em reais) por mês.
export type LinhaPlano = {
  id: number;
  nome: string;
  tipo: TipoCategoria;
  meses: number[]; // índice 0 = janeiro
};

/** Meta e realizado de uma categoria num período. Valores em reais. */
export type MetaDoPeriodo = { meta: number; realizado: number };
