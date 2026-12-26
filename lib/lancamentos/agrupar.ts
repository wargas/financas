import { nomeDia } from "@/lib/datas";
import type { MetaDoPeriodo } from "@/lib/planejamento/tipos";
import {
  FORMAS_PAGAMENTO_ROTULO,
  nomeDaOrigem,
  type LancamentoLinha,
  type OrigemLancamento,
} from "./tipos";

/** Como agrupar a lista de lançamentos. */
export type Agrupamento =
  "nenhum" | "categoria" | "data" | "tipo" | "pagamento" | "conta";

/** Rótulos das opções de agrupamento. */
export const AGRUPAMENTOS_ROTULO: Record<Agrupamento, string> = {
  nenhum: "Sem grupos",
  categoria: "Por categoria",
  data: "Por data",
  tipo: "Por tipo",
  pagamento: "Por pagamento",
  conta: "Por conta/cartão",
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
        : modo === "conta"
          ? `o:${l.origemId ?? ""}`
          : `d:${l.data}`;

function tituloGrupo(
  l: LancamentoLinha,
  modo: Exclude<Agrupamento, "nenhum">,
  origens: Map<string, OrigemLancamento>,
) {
  if (modo === "categoria") return l.categoriaNome;
  if (modo === "conta")
    return nomeDaOrigem(l.origemId, origens) ?? "Sem conta/cartão";
  if (modo === "tipo") return l.tipo === "receita" ? "Receitas" : "Despesas";
  if (modo === "pagamento") return FORMAS_PAGAMENTO_ROTULO[l.formaPagamento];
  return nomeDia(l.data);
}

const detalheOrigem = (o: OrigemLancamento | undefined) =>
  o
    ? [o.tipo === "cartao" ? "Cartão" : "Conta", o.banco]
        .filter(Boolean)
        .join(" · ")
    : null;

/**
 * Agrupa os lançamentos (na ordem em que vieram dentro de cada grupo).
 * Por categoria: receitas primeiro, depois despesas, cada tipo em ordem alfabética.
 * Por tipo: receitas e depois despesas. Por pagamento: à vista e depois cartão.
 * Por conta/cartão: contas, depois cartões, em ordem alfabética; os sem vínculo por último.
 * Por data: em ordem cronológica.
 */
export function agruparLancamentos(
  linhas: LancamentoLinha[],
  modo: Exclude<Agrupamento, "nenhum">,
  origens: Map<string, OrigemLancamento> = new Map(),
): GrupoLancamentos[] {
  const grupos = new Map<string, GrupoLancamentos>();
  for (const l of linhas) {
    const chave = chaveGrupo(l, modo);
    let g = grupos.get(chave);
    if (!g) {
      g = {
        chave,
        titulo: tituloGrupo(l, modo, origens),
        detalhe:
          modo === "categoria"
            ? l.tipo === "receita"
              ? "Receita"
              : "Despesa"
            : modo === "conta" && l.origemId
              ? detalheOrigem(origens.get(l.origemId))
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
  if (modo === "conta") {
    // 0 = conta, 1 = cartão, 2 = removida do Despezzas, 3 = sem vínculo.
    const ordem = (g: GrupoLancamentos) => {
      const id = g.lancamentos[0].origemId;
      if (!id) return 3;
      const o = origens.get(id);
      return o ? (o.tipo === "conta" ? 0 : 1) : 2;
    };
    return lista.sort(
      (a, b) =>
        ordem(a) - ordem(b) || a.titulo.localeCompare(b.titulo, "pt-BR"),
    );
  }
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
