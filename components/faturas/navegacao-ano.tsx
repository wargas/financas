"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Anterior/próximo ano das faturas, mantendo a aba e o mês abertos (eles mudam na URL
 * sem recarregar).
 */
export function NavegacaoAnoFaturas({
  ano,
  maximo,
}: {
  ano: number;
  maximo: number;
}) {
  const atual = useSearchParams();
  const href = (a: number) => {
    const params = new URLSearchParams({ ano: String(a) });
    for (const chave of ["aba", "mes"]) {
      const valor = atual.get(chave);
      if (valor) params.set(chave, valor);
    }
    return `/faturas?${params}`;
  };
  return (
    <nav className="flex items-center gap-1" aria-label="Ano">
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Ano anterior"
        disabled={ano <= 2000}
        nativeButton={false}
        render={<Link href={href(ano - 1)} />}
      >
        <ChevronLeft />
      </Button>
      <span className="min-w-12 text-center text-sm font-medium tabular-nums">
        {ano}
      </span>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Próximo ano"
        disabled={ano >= maximo}
        nativeButton={false}
        render={<Link href={href(ano + 1)} />}
      >
        <ChevronRight />
      </Button>
    </nav>
  );
}
