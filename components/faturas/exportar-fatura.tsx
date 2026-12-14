"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Landmark, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { exportarFaturaParaCaixa } from "@/lib/faturas/actions";
import { formatarBRL } from "@/lib/format";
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
  className,
}: {
  cartaoId: string;
  mes: string;
  cartao: string;
  valor: number;
  /** Valor da fatura no caixa, ou undefined se ainda não foi lançada. */
  noCaixa: number | undefined;
  className?: string;
}) {
  const router = useRouter();
  const [pendente, startTransition] = useTransition();
  const lancada = noCaixa !== undefined;
  const diferente = lancada && Math.abs(noCaixa - valor) >= 0.005;
  const rotulo = !lancada
    ? `Adicionar a fatura ${cartao} ao fluxo de caixa`
    : diferente
      ? `No caixa com ${formatarBRL(noCaixa)} — clique para atualizar para ${formatarBRL(valor)}`
      : "Já está no fluxo de caixa com este valor — clique para atualizar de novo";

  function exportar() {
    startTransition(async () => {
      const r = await exportarFaturaParaCaixa(cartaoId, mes);
      if (!r.ok) return void toast.error(r.erro);
      const d = r.dados;
      const acaoVer = {
        label: "Ver no caixa",
        onClick: () => router.push(`/caixa?mes=${d.mes}`),
      };
      if (d.acao === "adicionado")
        toast.success(`Fatura ${cartao} adicionada ao fluxo de caixa`, {
          description: formatarBRL(d.valor),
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
      aria-label={rotulo}
      title={rotulo}
      className={cn(
        "inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-100",
        !lancada && "md:opacity-0 md:group-hover:opacity-100",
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
    </button>
  );
}
