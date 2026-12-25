"use client";

import { useState, type ReactNode } from "react";
import { formatarBRL } from "@/lib/format";
import { cn } from "@/lib/utils";

export type MesDeFaturas = {
  /** "YYYY-MM" do vencimento. */
  mes: string;
  total: number;
  conteudo: ReactNode;
};

const NOMES = [
  "Jan",
  "Fev",
  "Mar",
  "Abr",
  "Mai",
  "Jun",
  "Jul",
  "Ago",
  "Set",
  "Out",
  "Nov",
  "Dez",
];

/**
 * Faturas de um mês do ano, com a escolha do mês por cima. O mês fica na URL (sem
 * navegar), para recarregar no mesmo lugar e manter a escolha ao trocar de ano.
 */
export function FaturasPorMes({
  meses,
  mesInicial,
  mesAtual,
}: {
  meses: MesDeFaturas[];
  mesInicial: string;
  mesAtual: string;
}) {
  const [mes, setMes] = useState(mesInicial);
  function escolher(novo: string) {
    setMes(novo);
    const url = new URL(window.location.href);
    url.searchParams.set("mes", novo.slice(5, 7));
    window.history.replaceState(null, "", url);
  }
  const escolhido = meses.find((m) => m.mes === mes) ?? meses[0];

  return (
    <>
      <div
        role="group"
        aria-label="Mês de vencimento"
        className="grid grid-cols-6 gap-1 rounded-xl border p-1 lg:grid-cols-12"
      >
        {meses.map((m) => {
          const ativo = m.mes === escolhido.mes;
          return (
            <button
              key={m.mes}
              type="button"
              aria-pressed={ativo}
              onClick={() => escolher(m.mes)}
              className={cn(
                "flex flex-col items-center rounded-lg px-1 py-1.5 text-sm transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
                ativo && "bg-primary text-primary-foreground hover:bg-primary",
              )}
            >
              <span className="font-medium">
                {NOMES[Number(m.mes.slice(5, 7)) - 1]}
                {m.mes === mesAtual && (
                  <span className="sr-only"> (mês atual)</span>
                )}
              </span>
              <span
                className={cn(
                  "text-[0.7rem] tabular-nums",
                  ativo ? "opacity-80" : "text-muted-foreground",
                  m.mes === mesAtual && !ativo && "text-primary",
                )}
              >
                {m.total ? formatarBRL(m.total).replace(/,\d{2}$/, "") : "—"}
              </span>
            </button>
          );
        })}
      </div>
      {escolhido.conteudo}
    </>
  );
}
