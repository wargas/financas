"use client";

import { CloudDownload, Repeat } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  AcoesLancamento,
  rotuloOrigem,
} from "@/components/lancamentos/acoes-lancamento";
import { formatarCompetencia, formatarData } from "@financas/core/datas";
import { formatarBRL } from "@financas/core/format";
import {
  FORMAS_PAGAMENTO_ROTULO,
  nomeDaOrigem,
  type OrigemLancamento,
} from "@financas/core/lancamentos/tipos";
import type { GrupoLancamentos } from "@financas/core/lancamentos/agrupar";
import type { LancamentoLinha } from "@financas/core/lancamentos/tipos";
import { CabecalhoGrupo } from "./cabecalho-grupo";
import { COR_TEXTO_RECEITA } from "@/lib/cores";
import { cn } from "@/lib/utils";

/** Lista de lançamentos em cartões, usada no celular no lugar da grade. */
export function ListaCards({
  linhas,
  selecionados,
  onSelecionar,
  onEditar,
  onPago,
  onCaixa,
  onConciliar,
  onDesfazerConciliacao,
  caixaDesabilitado,
  tagsFiltro,
  onTag,
  grupos = null,
  recolhidos = new Set(),
  onAlternarGrupo = () => {},
  mostrarCompetencia = false,
  origemPorId = new Map(),
  vazio,
  hoje,
}: {
  linhas: LancamentoLinha[];
  selecionados: Set<number>;
  onSelecionar: (l: LancamentoLinha, marcado: boolean) => void;
  onEditar: (l: LancamentoLinha) => void;
  onPago: (l: LancamentoLinha, pago: boolean) => void;
  onCaixa: (l: LancamentoLinha) => void;
  onConciliar: (l: LancamentoLinha) => void;
  onDesfazerConciliacao: (l: LancamentoLinha) => void;
  caixaDesabilitado: boolean;
  tagsFiltro: string[];
  onTag: (tag: string) => void;
  /** Lista agrupada (por categoria ou data); null = sem agrupar. */
  grupos?: GrupoLancamentos[] | null;
  recolhidos?: Set<string>;
  onAlternarGrupo?: (chave: string) => void;
  /** Vários meses na tela: indica a competência de cada um. */
  mostrarCompetencia?: boolean;
  /** Contas e cartões do Despezzas, para mostrar por onde passou. */
  origemPorId?: Map<string, OrigemLancamento>;
  vazio: string;
  /** Dia de hoje (YYYY-MM-DD), para o status de atrasado. */
  hoje: string;
}) {
  if (!linhas.length)
    return (
      <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">
        {vazio}
      </p>
    );

  const cartao = (l: LancamentoLinha) => {
    const marcado = selecionados.has(l.id);
    return (
      <li
        key={l.id}
        className={cn(
          "flex items-start gap-3 rounded-2xl border bg-card p-3 text-sm transition-colors",
          marcado && "border-primary bg-primary/5",
          l.semEfeito && "opacity-60",
        )}
      >
        <Checkbox
          checked={marcado}
          onCheckedChange={(v) => onSelecionar(l, v === true)}
          aria-label={`Selecionar ${l.descricao}`}
          className="mt-0.5"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          {/* Toque no corpo do cartão abre a edição. */}
          <button
            type="button"
            onClick={() => onEditar(l)}
            className="flex flex-col gap-1 text-left"
            title="Editar"
          >
            <span className="flex items-start justify-between gap-2">
              <span
                className={cn(
                  "min-w-0 font-medium break-words",
                  l.semEfeito && "line-through",
                )}
              >
                {l.descricao}
                {l.importado && (
                  <CloudDownload
                    aria-label={rotuloOrigem(l)}
                    className="ml-1.5 inline size-3.5 align-[-2px] text-muted-foreground"
                  >
                    <title>{rotuloOrigem(l)}</title>
                  </CloudDownload>
                )}
              </span>
              <span
                className={cn(
                  "shrink-0 font-semibold tabular-nums",
                  l.semEfeito && "line-through",
                  l.tipo === "receita" && COR_TEXTO_RECEITA,
                )}
              >
                {l.tipo === "receita" ? "+" : "−"} {formatarBRL(l.valor)}
              </span>
            </span>
            <span className="text-xs text-muted-foreground">
              {l.categoriaNome} · {formatarData(l.data)} ·{" "}
              {/* A conta ou o cartão, quando ligado; senão, a forma de pagamento. */}
              {nomeDaOrigem(l.origemId, origemPorId) ??
                FORMAS_PAGAMENTO_ROTULO[l.formaPagamento]}
              {mostrarCompetencia &&
                ` · comp. ${formatarCompetencia(l.competencia)}`}
            </span>
            {(l.recorrente ||
              l.semEfeito ||
              (!mostrarCompetencia &&
                l.competencia !== l.data.slice(0, 7))) && (
              <span className="flex flex-wrap gap-1">
                {!mostrarCompetencia &&
                  l.competencia !== l.data.slice(0, 7) && (
                    <Badge variant="outline" className="font-normal">
                      comp. {formatarCompetencia(l.competencia)}
                    </Badge>
                  )}
                {l.recorrente && (
                  <Badge variant="outline" className="gap-1 font-normal">
                    <Repeat className="size-3" />
                    {l.parcela}/{l.totalParcelas}
                  </Badge>
                )}
                {l.semEfeito && (
                  <Badge
                    variant="outline"
                    className="border-dashed font-normal text-muted-foreground"
                  >
                    sem efeito
                  </Badge>
                )}
              </span>
            )}
          </button>
          {l.tags.length > 0 && (
            <span className="flex flex-wrap gap-1">
              {l.tags.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => onTag(t)}
                  title={
                    tagsFiltro.includes(t)
                      ? `Tirar "${t}" do filtro`
                      : `Filtrar por "${t}"`
                  }
                >
                  <Badge
                    variant={tagsFiltro.includes(t) ? "default" : "secondary"}
                    className="font-normal"
                  >
                    {t}
                  </Badge>
                </button>
              ))}
            </span>
          )}
        </div>
        <AcoesLancamento
          lancamento={l}
          className="-mt-1 -mr-1 flex-col-reverse items-end gap-0"
          onEditar={onEditar}
          onPago={onPago}
          onCaixa={onCaixa}
          onConciliar={onConciliar}
          onDesfazerConciliacao={onDesfazerConciliacao}
          caixaDesabilitado={caixaDesabilitado}
          hoje={hoje}
        />
      </li>
    );
  };

  if (grupos)
    return (
      <div className="flex flex-col gap-3" aria-label="Lançamentos">
        {grupos.map((g) => {
          const recolhido = recolhidos.has(g.chave);
          return (
            <section key={g.chave} className="flex flex-col gap-2">
              <CabecalhoGrupo
                grupo={g}
                recolhido={recolhido}
                onAlternar={onAlternarGrupo}
                className="min-h-10 flex-wrap rounded-xl py-2"
              />
              {!recolhido && (
                <ul className="flex flex-col gap-2">
                  {g.lancamentos.map(cartao)}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    );

  return (
    <ul className="flex flex-col gap-2" aria-label="Lançamentos">
      {linhas.map(cartao)}
    </ul>
  );
}
