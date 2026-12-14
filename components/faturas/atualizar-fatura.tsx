"use client";

import { useTransition } from "react";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { atualizarFatura } from "@/lib/faturas/actions";
import { formatarBRL } from "@/lib/format";
import { cn } from "@/lib/utils";

const valorOuNada = (v: number | null) => (v ? formatarBRL(v) : "sem fatura");

/** Consulta de novo no Despezzas só esta fatura (aparece ao passar o mouse, no desktop). */
export function AtualizarFatura({
  cartaoId,
  mes,
  cartao,
  className,
}: {
  cartaoId: string;
  mes: string;
  cartao: string;
  className?: string;
}) {
  const [pendente, startTransition] = useTransition();
  const rotulo = `Atualizar a fatura ${cartao} no Despezzas`;

  function atualizar() {
    startTransition(async () => {
      const r = await atualizarFatura(cartaoId, mes);
      if (!r.ok) return void toast.error(r.erro);
      const { anterior, valor } = r.dados;
      toast.success(`Fatura ${cartao} atualizada`, {
        description:
          (anterior ?? 0) === (valor ?? 0)
            ? `Sem mudança: ${valorOuNada(valor)}`
            : `${valorOuNada(anterior)} → ${valorOuNada(valor)}`,
      });
    });
  }

  return (
    <button
      type="button"
      onClick={atualizar}
      disabled={pendente}
      aria-label={rotulo}
      title={rotulo}
      className={cn(
        "inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none md:opacity-0 md:group-hover:opacity-100",
        pendente && "md:opacity-100",
        className,
      )}
    >
      <RefreshCw className={cn("size-3.5", pendente && "animate-spin")} />
    </button>
  );
}
