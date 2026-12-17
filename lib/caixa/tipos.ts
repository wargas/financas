export type TipoMovimento = "entrada" | "saida";

export type MovimentoCaixa = {
  id: number;
  data: string; // YYYY-MM-DD
  descricao: string;
  tipo: TipoMovimento;
  valor: number; // reais, sempre positivo
};

export type CaixaDoMes = {
  mes: string; // YYYY-MM
  /** Sempre o saldo final do mês anterior. */
  saldoInicial: number;
  movimentos: MovimentoCaixa[];
};

export type MovimentoInput = {
  id?: number;
  data: string;
  descricao: string;
  tipo: TipoMovimento;
  valor: number;
};

/** Um mês no gráfico anual do caixa. */
export type ResumoMesCaixa = {
  mes: string; // YYYY-MM
  entradas: number;
  saidas: number;
  saldo: number | null; // saldo no fim do mês; null em meses futuros sem movimento
};
