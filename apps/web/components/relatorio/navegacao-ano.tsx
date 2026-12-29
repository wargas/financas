"use client";

import { useSearchParams } from "next/navigation";
import { PeriodoNav } from "@/components/periodo-nav";

/**
 * Anterior/próximo ano do relatório. Lê a aba da URL no cliente (ela muda via
 * replaceState, sem recarregar o servidor) para trocar de ano na mesma aba.
 */
export function NavegacaoAno({ ano }: { ano: number }) {
  const aba = useSearchParams().get("aba");
  const href = (a: number) => {
    const params = new URLSearchParams({ ano: String(a) });
    if (aba) params.set("aba", aba);
    return `/relatorio?${params}`;
  };
  return <PeriodoNav rotulo={String(ano)} anterior={href(ano - 1)} proximo={href(ano + 1)} />;
}
