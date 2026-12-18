import { nomeDia } from "@/lib/datas";
import type { MetaDoPeriodo } from "@/lib/planejamento/tipos";
import { FORMAS_PAGAMENTO_ROTULO, type LancamentoLinha } from "./tipos";

/** Como agrupar a lista de lançamentos. */
export type Agrupamento =
  "nenhum" | "categoria" | "data" | "tipo" | "pagamento";

/** Rótulos das opções de agrupamento. */
export const AGRUPAMENTOS_ROTULO: Record<Agrupamento, string> = {
  nenhum: "Sem grupos",
  categoria: "Por categoria",
  data: "Por data",
  tipo: "Por tipo",
  pagamento: "Por pagamento",
};

export type GrupoLancamentos = {
  chave: string;
  titulo: string;
  /** Detalhe do título (ex.: tipo da categoria). */
  detalhe: string | null;
  lancamentos: LancamentoLinha[];
  /** Somas sem os "sem efeito" (como os totais da tela). */
  receitas: number;
  despesas: number;
  /** Por categoria: meta e realizado nos meses da tela (null sem meta). */
  meta?: MetaDoPeriodo | null;
};

/** Chave do grupo de um lançamento. */
export const chaveGrupo = (l: LancamentoLinha, modo: Agrupamento) =>
  modo === "categoria"
    ? `c:${l.categoriaId}`
    : modo === "tipo"
      ? `t:${l.tipo}`
      : modo === "pagamento"
        ? `p:${l.formaPagamento}`
        : `d:${l.data}`;

function tituloGrupo(l: LancamentoLinha, modo: Exclude<Agrupamento, "nenhum">) {
  if (modo === "categoria") return l.categoriaNome;
  if (modo === "tipo") return l.tipo === "receita" ? "Receitas" : "Despesas";
  if (modo === "pagamento") return FORMAS_PAGAMENTO_ROTULO[l.formaPagamento];
  return nomeDia(l.data);
}

/**
 * Agrupa os lançamentos (na ordem em que vieram dentro de cada grupo).
 * Por categoria: receitas primeiro, depois despesas, cada tipo em ordem alfabética.
 * Por tipo: receitas e depois despesas. Por pagamento: à vista e depois cartão.
 * Por data: em ordem cronológica.
 */
export function agruparLancamentos(
  linhas: LancamentoLinha[],
  modo: Exclude<Agrupamento, "nenhum">,
): GrupoLancamentos[] {
  const grupos = new Map<string, GrupoLancamentos>();
  for (const l of linhas) {
    const chave = chaveGrupo(l, modo);
    let g = grupos.get(chave);
    if (!g) {
      g = {
        chave,
        titulo: tituloGrupo(l, modo),
        detalhe:
          modo === "categoria"
            ? l.tipo === "receita"
              ? "Receita"
              : "Despesa"
            : null,
        lancamentos: [],
        receitas: 0,
        despesas: 0,
      };
      grupos.set(chave, g);
    }
    g.lancamentos.push(l);
    if (!l.semEfeito)
      g[l.tipo === "receita" ? "receitas" : "despesas"] += l.valor;
  }
  const lista = [...grupos.values()];
  return modo === "categoria"
    ? lista.sort(
        (a, b) =>
          Number(a.lancamentos[0].tipo === "despesa") -
            Number(b.lancamentos[0].tipo === "despesa") ||
          a.titulo.localeCompare(b.titulo, "pt-BR"),
      )
    : modo === "tipo"
      ? // "t:receita" antes de "t:despesa"
        lista.sort((a, b) => b.chave.localeCompare(a.chave))
      : // "p:a_vista" antes de "p:cartao"; datas em ordem cronológica
        lista.sort((a, b) => a.chave.localeCompare(b.chave));
}
