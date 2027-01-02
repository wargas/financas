"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Landmark } from "lucide-react";
import { SeletorPeriodo } from "@/components/seletor-periodo";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { urlPeriodo, type Periodo } from "@financas/core/caixa/periodo";
import type { ContaCaixa, FiltroCaixaPor } from "@financas/core/caixa/tipos";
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

const TODAS = "todas";

/**
 * Período do fluxo de caixa, se ele filtra pela data ou pela competência e a
 * conta; os três vão para a URL (`?de=&ate=&por=&conta=`).
 */
export function FiltroPeriodo({
  periodo,
  por,
  conta,
  contas,
  parte = "tudo",
}: {
  /** Só o período (com data/competência), só a conta, ou os dois juntos. */
  parte?: "periodo" | "conta" | "tudo";
  periodo: Periodo;
  por: FiltroCaixaPor;
  /** Conta filtrada (null = todas). */
  conta: string | null;
  contas: ContaCaixa[];
}) {
  const router = useRouter();
  const [navegando, startNavegar] = useTransition();
  const ir = (p: Periodo, filtro: FiltroCaixaPor, c = conta) =>
    startNavegar(() =>
      router.push(urlPeriodo(p, filtro, c), { scroll: false }),
    );
  const itensConta = {
    [TODAS]: "Todas as contas",
    ...Object.fromEntries(contas.map((c) => [c.id, c.nome])),
    // Conta da URL que não está mais no Despezzas.
    ...(conta && !contas.some((c) => c.id === conta) && { [conta]: "Conta removida" }),
  };

  const seletorConta = (
    <>
      <Select
        items={itensConta}
        value={conta ?? TODAS}
        onValueChange={(v) => ir(periodo, por, !v || v === TODAS ? null : v)}
      >
        <SelectTrigger
          className="max-md:flex-1 md:w-52"
          aria-label="Conta"
        >
          <Landmark className="text-muted-foreground" />
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {Object.entries(itensConta).map(([v, nome]) => (
            <SelectItem key={v} value={v}>
              {nome}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  );
  const seletorPeriodo = (
    <>
      <div className="min-w-0 max-md:flex-1">
        <SeletorPeriodo
          periodo={periodo}
          carregando={navegando}
          onChange={(p) => ir(p, por)}
        />
      </div>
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
    </>
  );
  if (parte === "conta") return seletorConta;
  if (parte === "periodo")
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-2 max-md:w-full">
        {seletorPeriodo}
      </div>
    );
  return (
    <div className="flex flex-wrap items-center gap-2 max-md:w-full">
      {seletorConta}
      {seletorPeriodo}
    </div>
  );
}
