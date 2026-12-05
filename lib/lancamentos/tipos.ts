import type { TipoCategoria } from "@/lib/db/schema";

export type LancamentoLinha = {
  id: number;
  data: string; // YYYY-MM-DD
  competencia: string; // YYYY-MM
  descricao: string;
  categoriaId: number;
  categoriaNome: string;
  tipo: TipoCategoria;
  valor: number; // reais
  recorrente: boolean;
  serieId: string | null;
  parcela: number | null;
  totalParcelas: number | null;
  pago: boolean;
  observacao: string | null;
};

export type LancamentoInput = {
  id?: number;
  descricao: string;
  categoriaId: number;
  valor: number;
  data: string;
  competencia: string; // YYYY-MM; na recorrência, mantém a mesma distância da data em cada parcela
  recorrente: boolean;
  meses?: number; // só na criação de recorrente: quantidade de parcelas mensais
  pago: boolean;
  observacao?: string;
  aplicarNaSerie?: boolean; // edição: aplicar às próximas parcelas da série
};

/** Lista do mês por competência (o que pertence ao mês) ou pela data do pagamento/recebimento. */
export type VisaoMes = "competencia" | "data";
