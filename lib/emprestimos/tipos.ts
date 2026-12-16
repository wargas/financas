/** Empréstimo como a tela usa: valores em reais e taxa em percentual (1,99 = 1,99% a.m.). */
export type Emprestimo = {
  id: number;
  descricao: string;
  valor: number;
  taxaPercentual: number;
  parcela: number;
  prazo: number;
  /** Vencimento da 1ª parcela ("YYYY-MM-DD") ou null. */
  primeiraParcela: string | null;
  /** Data da contratação ("YYYY-MM-DD") ou null: define os juros até a 1ª parcela. */
  contratacao: string | null;
  /** Valor inicial da parcela balão (0 = sem balão): cobrada com a última parcela, corrigida pela taxa. */
  balao: number;
  /** Parcelas marcadas à mão: nº → paga (o balão é prazo + 1). */
  marcacoes: Record<number, boolean>;
};

/** Taxa ou parcela podem vir vazias: a que faltar é calculada. */
export type EmprestimoEntrada = Omit<
  Emprestimo,
  "id" | "taxaPercentual" | "parcela" | "marcacoes"
> & {
  id?: number;
  taxaPercentual: number | null;
  parcela: number | null;
};
