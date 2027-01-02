"use client";

import { ChevronDown } from "lucide-react";
import { formatarBRL } from "@financas/core/format";
import type { GrupoLancamentos } from "@financas/core/lancamentos/agrupar";
import type { MetaDoPeriodo } from "@financas/core/planejamento/tipos";
import { COR_FUNDO_TIPO, COR_TEXTO_RECEITA } from "@/lib/cores";
import { cn } from "@/lib/utils";

/** Cabeçalho de um grupo de lançamentos: título, quantidade e somas; clique recolhe. */
export function CabecalhoGrupo({
  grupo: g,
  recolhido,
  onAlternar,
  className,
}: {
  grupo: GrupoLancamentos;
  recolhido: boolean;
  onAlternar: (chave: string) => void;
  className?: string;
}) {
  const n = g.lancamentos.length;
  return (
    <button
      type="button"
      onClick={() => onAlternar(g.chave)}
      aria-expanded={!recolhido}
      className={cn(
        "flex h-full w-full items-center gap-2 bg-muted/70 px-3 text-left text-sm transition-colors hover:bg-muted",
        className,
      )}
    >
      <ChevronDown
        className={cn(
          "size-4 shrink-0 text-muted-foreground transition-transform",
          recolhido && "-rotate-90",
        )}
      />
      <span className="min-w-0 truncate font-semibold">{g.titulo}</span>
      {g.detalhe && (
        <span className="shrink-0 text-xs text-muted-foreground">
          {g.detalhe}
        </span>
      )}
      <span className="shrink-0 text-xs text-muted-foreground">
        <span className="max-sm:hidden">· </span>
        {n} {n === 1 ? "lançamento" : "lançamentos"}
      </span>
      {g.meta && <ProgressoMeta grupo={g} meta={g.meta} />}
      <span
        className={cn(
          "flex shrink-0 gap-3 text-xs font-medium tabular-nums",
          !g.meta && "ml-auto",
        )}
      >
        {g.receitas > 0 && (
          <span className={COR_TEXTO_RECEITA}>
            + {formatarBRL(g.receitas)}
          </span>
        )}
        {g.despesas > 0 && <span>− {formatarBRL(g.despesas)}</span>}
      </span>
    </button>
  );
}

const pct = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

/**
 * Atingimento da meta da categoria no período: realizado ÷ meta. Em despesas,
 * passar de 100% é estourar (vermelho); em receitas, chegar a 100% é o objetivo.
 */
function ProgressoMeta({
  grupo: g,
  meta: m,
}: {
  grupo: GrupoLancamentos;
  meta: MetaDoPeriodo;
}) {
  const receita = g.lancamentos[0]?.tipo === "receita";
  const fracao = m.realizado / m.meta;
  const estourou = !receita && fracao > 1;
  const atingiu = receita && fracao >= 1;
  const diferenca = Math.abs(m.meta - m.realizado);
  const restante = diferenca < 0.005
    ? "na meta"
    : estourou
    ? `${formatarBRL(diferenca)} acima`
    : atingiu
      ? fracao > 1
        ? `${formatarBRL(diferenca)} além`
        : "meta atingida"
      : `faltam ${formatarBRL(diferenca)}`;
  return (
    <span
      className="ml-auto flex shrink-0 items-center gap-2 text-xs tabular-nums"
      title={`Realizado ${formatarBRL(m.realizado)} de ${formatarBRL(m.meta)} de meta nos meses selecionados (por competência, sem os "sem efeito")`}
    >
      <span
        role="progressbar"
        aria-label={`Meta de ${g.titulo}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(fracao * 100)}
        className="h-2 w-20 overflow-hidden rounded-full bg-foreground/10 sm:w-36"
      >
        <span
          className={cn(
            "block h-full rounded-full",
            estourou
              ? "bg-destructive"
              : atingiu
                ? "bg-emerald-500"
                : COR_FUNDO_TIPO[receita ? "receita" : "despesa"],
          )}
          style={{ width: `${Math.min(fracao, 1) * 100}%` }}
        />
      </span>
      <span
        className={cn(
          "w-9 text-right font-medium",
          estourou
            ? "text-destructive"
            : atingiu
              ? "text-emerald-700 dark:text-emerald-400"
              : "text-muted-foreground",
        )}
      >
        {pct.format(fracao * 100)}%
      </span>
      <span
        className={cn(
          "text-muted-foreground max-sm:hidden",
          estourou && "text-destructive",
        )}
      >
        {restante}
        <span className="max-lg:hidden"> · meta {formatarBRL(m.meta)}</span>
      </span>
    </span>
  );
}
