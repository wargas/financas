import type { TipoCategoria } from "@/lib/db/schema";

export type CategoriaRelatorio = {
  id: number;
  nome: string;
  tipo: TipoCategoria;
  metas: number[]; // 12 meses, em reais
  realizado: number[]; // 12 meses (por competência), em reais
};

/** Despesa paga no cartão de crédito (forma de pagamento "cartão"). */
export type LancamentoCartao = {
  id: number;
  data: string; // YYYY-MM-DD (data da compra)
  /** Mês da competência: 0..11 no ano do relatório; -1 = dezembro do ano anterior. */
  mes: number;
  descricao: string;
  valor: number; // em reais
  categoria: string;
  parcela: number | null;
  totalParcelas: number | null;
  pago: boolean;
};

export type DadosRelatorio = {
  ano: number;
  /** Mês corrente dentro do ano (1..12); 0 se o ano ainda não começou, 13 se já terminou. */
  mesAtual: number;
  categorias: CategoriaRelatorio[];
};

export type Situacao = "fechado" | "aberto" | "futuro";
export type Status = "dentro" | "atencao" | "fora" | "sem_meta";

export function situacaoDoMes(mes: number, mesAtual: number): Situacao {
  return mes < mesAtual ? "fechado" : mes === mesAtual ? "aberto" : "futuro";
}

/** Tolerância de "atenção": até 10% acima da meta (despesa) ou abaixo dela (receita). */
const TOLERANCIA = 0.1;

/**
 * Cumprimento da meta de um período. Despesa: cumpre se gastou até a meta.
 * Receita: cumpre se recebeu ao menos a meta; só é julgada com o mês fechado.
 * `null` = nada a avaliar (futuro, sem meta e sem valor, receita em andamento).
 */
export function avaliar(tipo: TipoCategoria, meta: number, realizado: number, situacao: Situacao): Status | null {
  if (situacao === "futuro" || (meta === 0 && realizado === 0)) return null;
  if (tipo === "despesa") {
    if (meta === 0) return "sem_meta";
    const r = realizado / meta;
    return r <= 1 ? "dentro" : r <= 1 + TOLERANCIA ? "atencao" : "fora";
  }
  if (situacao === "aberto") return null;
  if (meta === 0) return "dentro";
  const r = realizado / meta;
  return r >= 1 ? "dentro" : r >= 1 - TOLERANCIA ? "atencao" : "fora";
}

/**
 * Meses que entram no acumulado: despesas até o mês corrente (o gasto já feito conta);
 * receitas só meses fechados (o mês corrente ainda pode receber).
 */
export function mesesAvaliados(tipo: TipoCategoria, mesAtual: number) {
  const ate = Math.min(12, tipo === "despesa" ? mesAtual : mesAtual - 1);
  return Math.max(0, ate);
}
