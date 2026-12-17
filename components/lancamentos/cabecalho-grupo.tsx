"use client";

import { ChevronDown } from "lucide-react";
import { formatarBRL } from "@/lib/format";
import type { GrupoLancamentos } from "@/lib/lancamentos/agrupar";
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
        "flex h-full w-full items-center gap-2 bg-muted/60 px-3 text-left text-sm hover:bg-muted",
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
      <span className="ml-auto flex shrink-0 gap-3 text-xs font-medium tabular-nums">
        {g.receitas > 0 && (
          <span className="text-emerald-700 dark:text-emerald-400">
            + {formatarBRL(g.receitas)}
          </span>
        )}
        {g.despesas > 0 && <span>− {formatarBRL(g.despesas)}</span>}
      </span>
    </button>
  );
}
