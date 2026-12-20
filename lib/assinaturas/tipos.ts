import type { FormaPagamento } from "@/lib/db/schema";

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

/** Mês já lançado de uma assinatura ("YYYY-MM" da competência). */
export type MesLancado = { assinaturaId: number; competencia: string };

export type LancamentoAssinaturasEntrada = {
  ids: number[];
  ano: number;
  /** Meses de 1 a 12. */
  meses: number[];
  categoriaId: number;
  formaPagamento: FormaPagamento;
};
