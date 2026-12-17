import { nomeDia } from "@/lib/datas";
import type { MetaDoPeriodo } from "@/lib/planejamento/tipos";
import type { LancamentoLinha } from "./tipos";

/** Como agrupar a lista de lançamentos. */
export type Agrupamento = "nenhum" | "categoria" | "data";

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
  modo === "categoria" ? `c:${l.categoriaId}` : `d:${l.data}`;

/**
 * Agrupa os lançamentos (na ordem em que vieram dentro de cada grupo).
 * Por categoria: receitas primeiro, depois despesas, cada tipo em ordem alfabética.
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
        titulo: modo === "categoria" ? l.categoriaNome : nomeDia(l.data),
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
    : lista.sort((a, b) => a.chave.localeCompare(b.chave));
}
