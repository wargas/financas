// Projeção do saldo do caixa: o saldo de hoje, o que já está lançado no caixa
// para depois e as faturas dos cartões que ainda não estão nele.

/** Quantos meses (a partir do atual) a projeção pode cobrir. */
export const HORIZONTES = [3, 6, 12] as const;
export type Horizonte = (typeof HORIZONTES)[number];
export const HORIZONTE_PADRAO: Horizonte = 6;

export function lerHorizonte(valor: unknown): Horizonte {
  const n = Number(Array.isArray(valor) ? valor[0] : valor);
  return (HORIZONTES as readonly number[]).includes(n)
    ? (n as Horizonte)
    : HORIZONTE_PADRAO;
}

/**
 * De onde veio o valor estimado de uma fatura: a soma no app, o saldo no banco ou,
 * na fatura aberta, a projeção no fechamento (com as compras à vista esperadas).
 */
export type FonteFaturaProjetada = "app" | "banco" | "projecao";

/** Fatura de um cartão que ainda não está no caixa e entra na projeção. */
export type FaturaProjetada = {
  cartaoId: string;
  cartao: string;
  mes: string; // YYYY-MM (o do vencimento)
  /** Dia em que entra na projeção: o vencimento, ou amanhã se já venceu sem pagar. */
  data: string;
  /**
   * Valor usado, em reais: o maior entre o estimado no app e o saldo no banco; na
   * fatura aberta, a projeção no fechamento, se for maior.
   */
  valor: number;
  /** Soma das compras ligadas à fatura no app. */
  noApp: number;
  /** Assinaturas do cartão que ainda não estão em nenhuma fatura no app. */
  assinaturas: number;
  /** Quanto falta pagar no banco (null = o banco ainda não tem essa fatura). */
  banco: number | null;
  /** Na fatura aberta: as compras à vista esperadas até o fechamento (senão 0). */
  aVistaEstimado: number;
  fonte: FonteFaturaProjetada;
  atrasada: boolean;
};

export type MesProjecao = {
  mes: string; // YYYY-MM
  /** Entradas e saídas já lançadas no caixa (depois de hoje). */
  entradas: number;
  saidas: number;
  /** Faturas projetadas (fora do caixa). */
  faturas: number;
  saldoFinal: number;
  /** Menor saldo ao fim de um dia do mês (no mês atual, de hoje em diante). */
  menorSaldo: number;
};

export type DiaProjecao = {
  dia: string; // YYYY-MM-DD
  entradas: number;
  /** Saídas do caixa e faturas projetadas do dia. */
  saidas: number;
  saldo: number;
};

export type Projecao = {
  hoje: string;
  /** Último dia projetado (o último do último mês). */
  ate: string;
  horizonte: Horizonte;
  saldoHoje: number;
  /** Dia (depois de hoje) com o menor saldo; null = nada muda até `ate`. */
  minimo: { data: string; saldo: number } | null;
  saldoFinal: number;
  porMes: MesProjecao[];
  /** As maiores saídas até o dia do menor saldo (vazio se `minimo` é null). */
  maioresSaidas: {
    data: string;
    descricao: string;
    valor: number;
    fatura: boolean;
  }[];
  dias: DiaProjecao[];
  faturas: FaturaProjetada[];
  /** Falha ao consultar o Despezzas (as faturas guardadas continuam valendo). */
  erro: string | null;
};
