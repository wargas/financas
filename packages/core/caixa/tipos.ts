export type TipoMovimento = "entrada" | "saida";

/** Como o período filtra: pela data da movimentação ou pelo mês de competência. */
export type FiltroCaixaPor = "data" | "competencia";

export type MovimentoCaixa = {
  id: number;
  data: string; // YYYY-MM-DD
  descricao: string;
  tipo: TipoMovimento;
  valor: number; // reais, sempre positivo
  competencia: string; // YYYY-MM (por padrão, o mês da data)
  pago: boolean;
  /**
   * De onde veio: importado do Despezzas, conciliado com uma transação do Despezzas
   * (lançado antes no app e ligado a ela) ou a fatura de um cartão exportada.
   * null = lançado à mão no caixa.
   */
  vinculo: VinculoMovimento | null;
  /** Conta do Despezzas (id) em que entrou ou saiu. */
  contaId: string;
  /** Parte de uma transferência entre contas: de qual conta saiu e em qual entrou. */
  transferencia: TransferenciaMovimento | null;
};

export type TransferenciaMovimento = {
  id: string;
  /** Conta de saída. */
  de: string;
  /** Conta de entrada. */
  para: string;
};

/** Conta do Despezzas, para escolher e mostrar no caixa. */
export type ContaCaixa = { id: string; nome: string; banco: string | null };

export type VinculoMovimento = "importado" | "conciliado" | "fatura";

/** O vínculo de um movimento pela coluna origem (ver lib/importacao/chaves). */
export function vinculoDaOrigem(
  origem: string | null,
): VinculoMovimento | null {
  if (!origem) return null;
  if (origem.startsWith("vinculo:")) return "conciliado";
  if (origem.startsWith("despezzas:")) return "importado";
  if (origem.startsWith("fatura:")) return "fatura";
  return null;
}

export type CaixaDoPeriodo = {
  de: string; // YYYY-MM-DD, inclusivo
  ate: string; // YYYY-MM-DD, inclusivo
  /** "YYYY-MM" quando o período é um mês inteiro; senão null. */
  mes: string | null;
  /** Filtro por data ou por competência (aí o período é sempre de meses inteiros). */
  por: FiltroCaixaPor;
  /** Só esta conta (null = todas). */
  contaId: string | null;
  /**
   * Por data: o saldo ao fim do dia anterior a `de`. Por competência: a soma de
   * tudo com competência antes do mês de `de`.
   */
  saldoInicial: number;
  /** O mesmo saldo inicial, separado por conta (id → reais); só as que têm algum. */
  saldosIniciais: Record<string, number>;
  movimentos: MovimentoCaixa[];
};

export type MovimentoInput = {
  id?: number;
  data: string;
  descricao: string;
  tipo: TipoMovimento;
  valor: number;
  /** YYYY-MM; sem ela, o mês da data. */
  competencia?: string;
  /** Sem ele, a nova fica não paga e a editada mantém como estava. */
  pago?: boolean;
  /** Conta do Despezzas; sem ela, a nova vai para a conta padrão e a editada mantém a sua. */
  contaId?: string;
};

/** Transferência entre duas contas: uma saída na de origem e uma entrada na de destino. */
export type TransferenciaInput = {
  /** Para editar uma existente. */
  id?: string;
  data: string;
  descricao?: string;
  valor: number;
  contaOrigem: string;
  contaDestino: string;
  competencia?: string;
  pago?: boolean;
};

/** Um mês no gráfico anual do caixa. */
export type ResumoMesCaixa = {
  mes: string; // YYYY-MM
  entradas: number;
  saidas: number;
  saldo: number | null; // saldo no fim do mês; null em meses futuros sem movimento
};

/** Campos a mudar em várias movimentações de uma vez; ausente = manter. */
export type AlteracaoMovimentosLote = {
  tipo?: TipoMovimento;
  data?: string;
  descricao?: string;
  valor?: number;
  pago?: boolean;
  /** Nova conta (não vale para transferências). */
  contaId?: string;
  /**
   * Nova competência: um mês fixo para todas (`{ mes: "YYYY-MM" }`) ou relativa
   * à data de cada uma (`{ meses: -1 }` = mês anterior à data, 0 = mês da data).
   * Sem ela, se a data mudar, cada uma mantém a distância que tinha.
   */
  competencia?: { mes: string } | { meses: number };
};

/** Um dia no gráfico do caixa. */
export type ResumoDiaCaixa = {
  dia: string; // YYYY-MM-DD
  entradas: number;
  saidas: number;
  saldo: number | null; // saldo no fim do dia; null depois do último dia com movimento (e de hoje)
};

/** Abaixo disso o caixa mínimo futuro ganha um alerta. */
export const LIMITE_ALERTA_CAIXA = 1000;
