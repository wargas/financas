"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  CreditCard,
  ReceiptText,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatarCompetencia } from "@financas/core/datas";
import { somarMesesFatura } from "@financas/core/faturas/ciclo";
import { formatarBRL } from "@financas/core/format";

/**
 * Aviso acima da lista quando ela mostra as compras de uma fatura do cartão (e não
 * os lançamentos dos meses): o cartão, a fatura, a soma nela e a navegação.
 */
export function FaturaFiltrada({
  cartaoId,
  cartao,
  fatura,
  compras,
  valor,
}: {
  cartaoId: string;
  cartao: string;
  /** YYYY-MM do vencimento. */
  fatura: string;
  compras: number;
  /** Soma das partes das compras nesta fatura (sem as "sem efeito"), em reais. */
  valor: number;
}) {
  const atual = useSearchParams();
  const com = (f: string | null) => {
    const p = new URLSearchParams(atual.toString());
    if (f) p.set("fatura", f);
    else p.delete("fatura");
    return `/lancamentos?${p.toString().replaceAll("%2C", ",")}`;
  };

  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-primary/40 bg-primary/5 px-3 py-2 text-sm">
      <CreditCard
        className="size-4 shrink-0 text-muted-foreground"
        aria-hidden
      />
      <p className="min-w-0 flex-1">
        <span className="font-medium">
          Fatura {cartao} · {formatarCompetencia(fatura)}
        </span>
        <span className="text-muted-foreground">
          {" "}
          — {compras} {compras === 1 ? "compra" : "compras"},{" "}
          {formatarBRL(valor)} nesta fatura. A lista mostra o valor inteiro de
          cada compra.
        </span>
      </p>
      <nav className="flex items-center gap-1" aria-label="Fatura">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Fatura anterior"
          nativeButton={false}
          render={<Link href={com(somarMesesFatura(fatura, -1))} />}
        >
          <ChevronLeft />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Próxima fatura"
          nativeButton={false}
          render={<Link href={com(somarMesesFatura(fatura, 1))} />}
        >
          <ChevronRight />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          nativeButton={false}
          render={<Link href={`/faturas/${cartaoId}/${fatura}`} />}
        >
          <ReceiptText /> Detalhar
        </Button>
        <Button
          variant="ghost"
          size="sm"
          nativeButton={false}
          render={<Link href={com(null)} />}
        >
          <X /> Voltar aos meses
        </Button>
      </nav>
    </div>
  );
}
