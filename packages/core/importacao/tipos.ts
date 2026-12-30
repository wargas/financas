import type { FormaPagamento, TipoCategoria } from "../db/schema";

export type NaturezaItem = "normal" | "transferencia" | "fatura" | "saldo_anterior";

export type CompraParcelada = {
  chave: string; // externo_id da compra à vista (igual para todas as parcelas)
  titulo: string; // sem o sufixo "1/2"
  data: string; // data da compra (YYYY-MM-DD)
  valor: number; // valor total, em reais
  parcelas: number;
  chavesParcelas: string[]; // externo_id de cada parcela conhecida
};

export type ItemImportacao = {
  chave: string; // externo_id
  titulo: string;
  descricao: string | null;
  data: string; // YYYY-MM-DD
  valor: number; // reais
  tipo: TipoCategoria;
  pago: boolean;
  origem: string | null; // conta ou cartão
  /** Id da conta ou do cartão no Despezzas. */
  origemId: string | null;
  /** Cartão de crédito ou à vista (conta), conforme a origem no Despezzas. */
  formaPagamento: FormaPagamento;
  parcela: string | null; // "3/10"
  despezzasCategoriaId: string | null;
  despezzasCategoria: string | null;
  natureza: NaturezaItem;
  /** Em parcelas: a compra inteira, para importar à vista na data da compra (competência). */
  compra: CompraParcelada | null;
  jaImportado: boolean;
  /** Marcado "sem efeito": não é para importar e fica escondido na lista. */
  semEfeito: boolean;
  /** A compra desta parcela já foi importada à vista. */
  importadoAVista: boolean;
  /** Alguma parcela desta compra já foi importada sozinha: à vista duplicaria o valor. */
  parcelaJaImportada: boolean;
  categoriaSugerida: number | null;
  /** Cobrança reconhecida de uma assinatura: importa vinculada a ela, na competência do vencimento. */
  assinatura: { id: number; descricao: string; competencia: string } | null;
  /** Lançamentos manuais que podem ser este item (mesmo tipo e valor, data próxima). */
  conciliaveis: LancamentoConciliavel[];
};

/** Lançamento cadastrado à mão que pode ser conciliado com um item do Despezzas. */
export type LancamentoConciliavel = {
  id: number;
  descricao: string;
  categoriaNome: string;
  data: string;
  valor: number;
  pago: boolean;
  /** Chave do item a vincular: a do item ou, se bate com o total, a da compra parcelada. */
  chave: string;
  aVista: boolean;
  /** Dias entre o item (ou a compra) e o lançamento (positivo = lançamento depois). */
  dias: number;
};

/**
 * O que buscar no Despezzas: um intervalo de datas e, opcionalmente, um trecho da
 * descrição e uma conta ou cartão ("conta:<id>" / "cartao:<id>").
 */
export type ConsultaImportacao = {
  de: string;
  ate: string;
  busca: string | null;
  origem: string | null;
  /** Só lançamentos de contas ou só de cartões; null = todos. */
  tipoOrigem?: TipoOrigem | null;
};

export type TipoOrigem = "conta" | "cartao";

/** Se o lançamento do Despezzas é do tipo de origem pedido (cartão = tem cartão de crédito). */
export function daOrigem(t: { credit_card: unknown }, tipo: TipoOrigem | null | undefined) {
  if (!tipo) return true;
  return tipo === "cartao" ? !!t.credit_card : !t.credit_card;
}

export const ORIGEM_REGEX = /^(conta|cartao):[0-9a-f-]{36}$/i;

/**
 * Distância máxima padrão, em dias, entre o lançamento e o item do Despezzas. Cada
 * usuário pode mudar em Configurações (ver `configuracoes/preferencias`).
 */
export const JANELA_CONCILIACAO_PADRAO = 5;
export const JANELA_CONCILIACAO_MAXIMA = 60;

/** Item do Despezzas que pode ser o mesmo lançamento cadastrado à mão. */
export type CandidatoConciliacao = {
  chave: string;
  titulo: string;
  descricao: string | null;
  data: string;
  valor: number;
  origem: string | null;
  /** Id da conta ou do cartão no Despezzas. */
  origemId: string | null;
  formaPagamento: FormaPagamento;
  pago: boolean;
  /** "3/10" quando é uma parcela. */
  parcela: string | null;
  /** A compra parcelada inteira (o lançamento tem o valor total da compra). */
  aVista: boolean;
  /** Na compra inteira: uma parcela dela no Despezzas (chave, data e número), para achar as faturas. */
  parcelaDespezzas?: { chave: string; data: string; numero: number };
  /** Dias entre a data do lançamento e a do item (positivo = item depois). */
  dias: number;
};

/** Lançamento do Despezzas que ainda não está no app (para o aviso no menu). */
export type Pendente = {
  chave: string;
  titulo: string;
  data: string; // YYYY-MM-DD
  valor: number; // reais
  tipo: TipoCategoria;
};

/** Pendentes de importar num período recente (o link do aviso abre esse período). */
export type PendentesImportacao = { de: string; ate: string; itens: Pendente[] };

/**
 * Vínculo de uma transação do Despezzas com o fluxo de caixa:
 * - "criado": a conciliação do caixa criou a movimentação;
 * - "vinculado": ligada a uma movimentação que já estava lá;
 * - "fatura": é o pagamento de uma fatura exportada pela página de cartões;
 * - "sem_efeito": não mexe no caixa (ex.: transferência entre contas próprias).
 */
export type SituacaoCaixa = "criado" | "vinculado" | "fatura" | "sem_efeito";

/** Transação do Despezzas na conciliação do fluxo de caixa. */
export type ItemCaixa = {
  chave: string;
  titulo: string;
  descricao: string | null;
  data: string; // YYYY-MM-DD
  valor: number; // reais
  tipo: TipoCategoria;
  origem: string | null; // conta ou cartão
  /** Compra no cartão de crédito (sai do caixa só no pagamento da fatura). */
  cartao: boolean;
  natureza: NaturezaItem;
  parcela: string | null;
  situacao: SituacaoCaixa | null;
  /** Também importada como lançamento (despesa/receita). */
  lancamento: boolean;
  /** Movimentação do caixa que parece ser esta (mesmo tipo e valor, data próxima). */
  parecida: { descricao: string; data: string; fatura: boolean } | null;
};
