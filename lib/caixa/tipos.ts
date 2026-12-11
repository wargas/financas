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
  saldoInicial: number;
  /** Informado pelo usuário para este mês; senão, calculado a partir dos meses anteriores. */
  saldoInformado: boolean;
  /** Saldo final do mês anterior (mesmo que este mês tenha saldo informado). */
  saldoFinalAnterior: number;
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
