import type { Agrupamento } from "./agrupar";
import type { FormaPagamento } from "@/lib/db/schema";
import type { VisaoMes } from "./tipos";

export type FiltroTipo = "todos" | "receita" | "despesa";
export type FiltroStatus = "todos" | "pendente" | "pago" | "sem_efeito";
/** Importados do Despezzas (inclui os conciliados) ou cadastrados à mão. */
export type FiltroOrigem = "todos" | "importado" | "manual";
export type FiltroPagamento = "todos" | FormaPagamento;

/** Filtros da lista de lançamentos; ficam na URL para valer ao trocar de mês ou de visão. */
export type FiltrosLancamentos = {
  tipo: FiltroTipo;
  status: FiltroStatus;
  origem: FiltroOrigem;
  pagamento: FiltroPagamento;
  /** Id da conta ou do cartão do Despezzas; "" = todos; "sem" = sem vínculo. */
  conta: string;
  /**
   * Fatura (YYYY-MM do vencimento) do cartão em `conta`; "" = nenhuma. Com ela, a
   * lista traz as compras dessa fatura em vez dos lançamentos dos meses.
   */
  fatura: string;
  /** Não é filtro, mas também fica na URL: a lista agrupada (categoria, data, tipo, pagamento ou conta). */
  agrupar: Agrupamento;
  /** Ids das categorias marcadas; vazio = todas. */
  categoriaIds: string[];
  tags: string[];
  busca: string;
};

export const FILTROS_PADRAO: FiltrosLancamentos = {
  tipo: "todos",
  status: "todos",
  origem: "todos",
  pagamento: "todos",
  conta: "",
  fatura: "",
  agrupar: "nenhum",
  categoriaIds: [],
  tags: [],
  busca: "",
};

/** Parâmetros da URL que guardam os filtros. */
const PARAMS_FILTRO = [
  "tipo",
  "status",
  "origem",
  "pagamento",
  "conta",
  "fatura",
  "agrupar",
  "cat",
  "tag",
  "q",
];

const TIPOS: FiltroTipo[] = ["receita", "despesa"];
const STATUS: FiltroStatus[] = ["pendente", "pago", "sem_efeito"];
const ORIGENS: FiltroOrigem[] = ["importado", "manual"];
const PAGAMENTOS: FiltroPagamento[] = ["a_vista", "cartao"];
const AGRUPAMENTOS: Agrupamento[] = [
  "categoria",
  "data",
  "tipo",
  "pagamento",
  "conta",
];
/** Filtro de conta: o id (UUID) ou "sem". */
const CONTA_REGEX = /^(sem|[0-9a-f-]{36})$/i;
const FATURA_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Lê os filtros da URL, ignorando valores inválidos. */
export function lerFiltros(params: URLSearchParams): FiltrosLancamentos {
  const tipo = params.get("tipo") as FiltroTipo;
  const status = params.get("status") as FiltroStatus;
  const origem = params.get("origem") as FiltroOrigem;
  const pagamento = params.get("pagamento") as FiltroPagamento;
  const agrupar = params.get("agrupar") as Agrupamento;
  const conta = params.get("conta") ?? "";
  const fatura = params.get("fatura") ?? "";
  const contaValida = CONTA_REGEX.test(conta) ? conta : "";
  return {
    tipo: TIPOS.includes(tipo) ? tipo : "todos",
    status: STATUS.includes(status) ? status : "todos",
    origem: ORIGENS.includes(origem) ? origem : "todos",
    pagamento: PAGAMENTOS.includes(pagamento) ? pagamento : "todos",
    conta: contaValida,
    // Só vale com um cartão escolhido.
    fatura:
      contaValida && contaValida !== "sem" && FATURA_REGEX.test(fatura)
        ? fatura
        : "",
    agrupar: AGRUPAMENTOS.includes(agrupar) ? agrupar : "nenhum",
    categoriaIds: [
      ...new Set(params.getAll("cat").filter((c) => /^\d+$/.test(c))),
    ],
    tags: [...new Set(params.getAll("tag").filter(Boolean))],
    busca: params.get("q") ?? "",
  };
}

/** Grava os filtros em `params` (os que estão no padrão saem da URL). */
export function gravarFiltros(params: URLSearchParams, f: FiltrosLancamentos) {
  for (const k of PARAMS_FILTRO) params.delete(k);
  if (f.tipo !== "todos") params.set("tipo", f.tipo);
  if (f.status !== "todos") params.set("status", f.status);
  if (f.origem !== "todos") params.set("origem", f.origem);
  if (f.pagamento !== "todos") params.set("pagamento", f.pagamento);
  if (f.conta) params.set("conta", f.conta);
  if (f.fatura) params.set("fatura", f.fatura);
  if (f.agrupar !== "nenhum") params.set("agrupar", f.agrupar);
  for (const c of f.categoriaIds) params.append("cat", c);
  for (const t of f.tags) params.append("tag", t);
  if (f.busca) params.set("q", f.busca);
}

/** Converte os searchParams da página em URLSearchParams. */
export function paraURLSearchParams(
  sp: Record<string, string | string[] | undefined>,
) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(sp))
    for (const x of [v].flat()) if (x !== undefined) params.append(k, x);
  return params;
}

/**
 * URL da tela de lançamentos para um ou mais meses ("YYYY-MM").
 * Com `atual` (os parâmetros da URL de agora), mantém os filtros aplicados
 * (menos a fatura: escolher meses sai da lista da fatura).
 */
export function urlLancamentos(
  chaves: string[],
  visao: VisaoMes,
  atual?: URLSearchParams,
) {
  const params = new URLSearchParams();
  if (chaves.length === 1) params.set("mes", chaves[0]);
  else params.set("meses", chaves.join(","));
  if (visao === "data") params.set("visao", "data");
  if (atual)
    for (const k of PARAMS_FILTRO)
      if (k !== "fatura") for (const v of atual.getAll(k)) params.append(k, v);
  return `/lancamentos?${params.toString().replaceAll("%2C", ",")}`;
}
