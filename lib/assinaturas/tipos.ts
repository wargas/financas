import type { FormaPagamento } from "@/lib/db/schema";

/** Assinatura como a tela usa: valor em reais. */
export type Assinatura = {
  id: number;
  descricao: string;
  /** Valor mensal, em reais. */
  valor: number;
  /** Dia do mês do vencimento (1..31). */
  diaVencimento: number;
  /** Cartão de crédito do Despezzas em que é cobrada, se houver. */
  cartao: { id: string; nome: string } | null;
  /** Como a cobrança aparece na fatura (trecho do título), se informado. */
  nomeNaFatura: string | null;
};

/** Cartão do Despezzas que pode ser escolhido. */
export type OpcaoCartao = { id: string; nome: string; banco: string | null };

export type AssinaturaEntrada = Omit<
  Assinatura,
  "id" | "cartao" | "nomeNaFatura"
> & {
  nomeNaFatura?: string | null;
  id?: number;
  /** Id do cartão no Despezzas; null = sem cartão. */
  cartaoId: string | null;
};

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

/** Última cobrança reconhecida de uma assinatura no Despezzas. */
export type UltimaCobranca = {
  data: string; // YYYY-MM-DD
  /** Vencimento a que a cobrança corresponde. */
  vencimento: string;
  /** Em reais. */
  valor: number;
  /** Título da cobrança no cartão. */
  titulo: string;
  /** Diferente do valor cadastrado (1% ou mais). */
  outroValor: boolean;
};
