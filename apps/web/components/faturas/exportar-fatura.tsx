"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Landmark, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { exportarFaturaParaCaixa } from "@/lib/faturas/actions";
import type { FonteValorFatura } from "@financas/core/faturas/caixa";
import { formatarBRL } from "@financas/core/format";
import { cn } from "@/lib/utils";

/**
 * Botão sobre o valor da fatura: lança no fluxo de caixa ou atualiza o valor já
 * lançado. Fica sempre visível quando a fatura já está no caixa (indicando se o
 * valor de lá está diferente); senão aparece ao passar o mouse.
 */
export function ExportarFatura({
  cartaoId,
  mes,
  cartao,
  valor,
  noCaixa,
  fonte = "banco",
  texto,
  className,
}: {
  cartaoId: string;
  mes: string;
  cartao: string;
  valor: number;
  /** Valor da fatura no caixa, ou undefined se ainda não foi lançada. */
  noCaixa: number | undefined;
  /** "app" lança a soma das compras no app em vez do valor do banco. */
  fonte?: FonteValorFatura;
  /** Texto visível ao lado do ícone (sem ele, só o ícone). */
  texto?: string;
  className?: string;
}) {
  const router = useRouter();
  const [pendente, startTransition] = useTransition();
  const lancada = noCaixa !== undefined;
  const diferente = lancada && Math.abs(noCaixa - valor) >= 0.005;
  const doApp = fonte === "app" ? " o valor apurado no app" : "";
  const rotulo = !lancada
    ? `Adicionar ao fluxo de caixa a fatura ${cartao}${doApp ? ` com${doApp}` : ""} (${formatarBRL(valor)})`
    : diferente
      ? `No caixa com ${formatarBRL(noCaixa)} — clique para atualizar para ${formatarBRL(valor)}${doApp ? `,${doApp}` : ""}`
      : "Já está no fluxo de caixa com este valor — clique para atualizar de novo";

  function exportar() {
    startTransition(async () => {
      const r = await exportarFaturaParaCaixa(cartaoId, mes, fonte);
      if (!r.ok) return void toast.error(r.erro);
      const d = r.dados;
      const acaoVer = {
        label: "Ver no caixa",
        onClick: () => router.push(`/caixa?mes=${d.mes}`),
      };
      if (d.acao === "adicionado")
        toast.success(`Fatura ${cartao} adicionada ao fluxo de caixa`, {
          description: `${formatarBRL(d.valor)}${doApp ? `, apurado no app` : ""}`,
          action: acaoVer,
        });
      else
        toast.success(`Fatura ${cartao} atualizada no fluxo de caixa`, {
          description:
            d.anterior === d.valor
              ? `O valor já era ${formatarBRL(d.valor)}`
              : `${formatarBRL(d.anterior!)} → ${formatarBRL(d.valor)}`,
          action: acaoVer,
        });
    });
  }

  return (
    <button
      type="button"
      onClick={exportar}
      disabled={pendente}
      aria-label={texto ? undefined : rotulo}
      title={rotulo}
      className={cn(
        "inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md",
        texto ? "h-7 px-2 text-xs font-medium" : "size-6",
        "text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        lancada &&
          !diferente &&
          "[&_svg]:text-emerald-600 dark:[&_svg]:text-emerald-400",
        diferente && "[&_svg]:text-amber-600 dark:[&_svg]:text-amber-400",
        className,
      )}
    >
      {pendente ? (
        <Loader2 className="size-3.5 animate-spin" />
      ) : (
        <Landmark className="size-3.5" />
      )}
      {texto}
    </button>
  );
}
