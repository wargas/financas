"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { SeletorPeriodo } from "@/components/seletor-periodo";
import { urlPeriodo, type Periodo } from "@financas/core/caixa/periodo";
import type { FiltroCaixaPor } from "@financas/core/caixa/tipos";
import { cn } from "@/lib/utils";

const OPCOES = [
  ["data", "Data", "Data", "Filtrar pela data da movimentação"],
  [
    "competencia",
    "Competência",
    "Comp.",
    "Filtrar pelo mês de competência da movimentação",
  ],
] as const;

/**
 * Período do fluxo de caixa e se ele filtra pela data ou pela competência; os
 * dois vão para a URL (`?de=&ate=&por=`).
 */
export function FiltroPeriodo({
  periodo,
  por,
}: {
  periodo: Periodo;
  por: FiltroCaixaPor;
}) {
  const router = useRouter();
  const [navegando, startNavegar] = useTransition();
  const ir = (p: Periodo, filtro: FiltroCaixaPor) =>
    startNavegar(() => router.push(urlPeriodo(p, filtro), { scroll: false }));

  return (
    <div className="flex items-center gap-2 max-md:w-full">
      <div
        className="flex shrink-0 gap-1 rounded-xl bg-muted p-1"
        role="radiogroup"
        aria-label="Filtrar por"
      >
        {OPCOES.map(([v, nome, curto, dica]) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={por === v}
            aria-label={nome}
            title={dica}
            onClick={() => por !== v && ir(periodo, v)}
            className={cn(
              "rounded-lg px-2.5 py-0.5 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors",
              por === v && "bg-background text-foreground shadow-sm",
            )}
          >
            <span className="sm:hidden">{curto}</span>
            <span className="max-sm:hidden">{nome}</span>
          </button>
        ))}
      </div>
      <div className="min-w-0 flex-1">
        <SeletorPeriodo
          periodo={periodo}
          carregando={navegando}
          onChange={(p) => ir(p, por)}
        />
      </div>
    </div>
  );
}
