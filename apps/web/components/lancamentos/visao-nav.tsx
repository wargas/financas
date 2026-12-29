"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { VisaoMes } from "@financas/core/lancamentos/tipos";
import { urlLancamentos } from "@financas/core/lancamentos/url";
import { cn } from "@/lib/utils";

/** Alterna entre agrupar por competência ou por data, mantendo os filtros da URL. */
export function VisaoNav({
  chaves,
  visao,
}: {
  chaves: string[];
  visao: VisaoMes;
}) {
  const atual = useSearchParams();
  const varios = chaves.length > 1;
  const opcoes = [
    [
      "competencia",
      "Competência",
      `Lançamentos que pertencem ${varios ? "a estes meses" : "a este mês"} no planejamento`,
    ],
    [
      "data",
      "Data",
      `Lançamentos com data ${varios ? "nestes meses" : "neste mês"}`,
    ],
  ] as const;
  return (
    <nav
      className="inline-flex rounded-lg bg-muted p-0.5"
      aria-label="Agrupar por"
    >
      {opcoes.map(([v, nome, dica]) => (
        <Link
          key={v}
          href={urlLancamentos(chaves, v, atual)}
          title={dica}
          aria-current={visao === v ? "page" : undefined}
          className={cn(
            "rounded-md px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors",
            visao === v && "bg-background text-foreground shadow-sm",
          )}
        >
          {nome}
        </Link>
      ))}
    </nav>
  );
}
