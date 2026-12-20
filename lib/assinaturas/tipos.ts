/** Assinatura como a tela usa: valor em reais. */
export type Assinatura = {
  id: number;
  descricao: string;
  /** Valor mensal, em reais. */
  valor: number;
  /** Dia do mês do vencimento (1..31). */
  diaVencimento: number;
};

export type AssinaturaEntrada = Omit<Assinatura, "id"> & { id?: number };
