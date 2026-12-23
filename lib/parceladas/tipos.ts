/** Compra parcelada como a tela usa: valores em reais. */
export type CompraParcelada = {
  id: number;
  descricao: string;
  /** Valor de cada parcela, em reais. */
  valorParcela: number;
  quantidade: number;
  /** Mês (fatura) da 1ª parcela, "YYYY-MM". */
  primeiraParcela: string;
  cartao: { id: string; nome: string };
  /** Parcelas fora do mês original: nº da parcela → meses de deslocamento. */
  ajustes: Record<number, number>;
  /** Parcelas marcadas como pagas (as de meses anteriores já contam como pagas). */
  marcadas: number[];
};

export type CompraParceladaEntrada = Omit<
  CompraParcelada,
  "id" | "cartao" | "ajustes" | "marcadas"
> & {
  id?: number;
  /** Id do cartão no Despezzas. */
  cartaoId: string;
};

export const MAX_PARCELAS = 120;

/** Quantos meses uma parcela pode ficar fora do mês original. */
export const MAX_DESLOCAMENTO = 12;
