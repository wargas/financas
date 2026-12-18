import type { FormaPagamento, TipoCategoria } from "@/lib/db/schema";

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
  semEfeito: boolean; // registrado, mas fora de todos os totais
  formaPagamento: FormaPagamento;
  /** Veio da importação do Despezzas (tem externo_id). */
  importado: boolean;
  /** Cadastrado à mão e conciliado com um item do Despezzas (pode ser desfeito). */
  conciliado: boolean;
  observacao: string | null;
  tags: string[];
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
  semEfeito?: boolean; // ausente = mantém (na edição) / falso (na criação)
  formaPagamento?: FormaPagamento; // ausente = mantém (na edição) / à vista (na criação)
  observacao?: string;
  aplicarNaSerie?: boolean; // edição: aplicar às próximas parcelas da série
  tags?: string[]; // ausente = mantém as tags atuais (na edição)
};

export const OPCOES_FORMA_PAGAMENTO: FormaPagamento[] = ["a_vista", "cartao"];
export const FORMAS_PAGAMENTO_ROTULO: Record<FormaPagamento, string> = {
  a_vista: "À vista",
  cartao: "Cartão",
};

export const TAG_MAX_CARACTERES = 40;
export const TAGS_POR_LANCAMENTO = 10;

/** Comparação de tags sem diferenciar maiúsculas nem acentos (como o banco). */
export const chaveTag = (s: string) =>
  s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Limpa espaços, corta no tamanho máximo e remove repetidas (mantém a 1ª grafia). */
export function normalizarTags(tags: string[]) {
  const vistas = new Set<string>();
  const saida: string[] = [];
  for (const t of tags) {
    const nome = t.replace(/\s+/g, " ").trim().slice(0, TAG_MAX_CARACTERES).trim();
    if (!nome || vistas.has(chaveTag(nome))) continue;
    vistas.add(chaveTag(nome));
    saida.push(nome);
  }
  return saida;
}

/** Lista do mês por competência (o que pertence ao mês) ou pela data do pagamento/recebimento. */
export type VisaoMes = "competencia" | "data";
