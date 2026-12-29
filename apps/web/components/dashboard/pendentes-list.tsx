"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Checkbox } from "@/components/ui/checkbox";
import { formatarData, hojeISO } from "@financas/core/datas";
import { formatarBRL } from "@financas/core/format";
import { alternarPago } from "@/lib/lancamentos/actions";
import type { LancamentoLinha } from "@financas/core/lancamentos/tipos";

export function PendentesList({ itens }: { itens: LancamentoLinha[] }) {
  const [pendente, startTransition] = useTransition();
  const hoje = hojeISO();

  if (!itens.length) {
    return <p className="text-sm text-muted-foreground">Nada pendente até o fim do mês. 🎉</p>;
  }

  return (
    <ul className="divide-y">
      {itens.map((l) => {
        const atrasado = l.data < hoje;
        return (
          <li key={l.id} className="flex items-center gap-3 py-2">
            <Checkbox
              disabled={pendente}
              aria-label={`Marcar "${l.descricao}" como ${l.tipo === "receita" ? "recebido" : "pago"}`}
              onCheckedChange={() =>
                startTransition(async () => {
                  const r = await alternarPago(l.id, true);
                  if (!r.ok) toast.error(r.erro);
                })
              }
            />
            <div className="grid min-w-0 flex-1">
              <span className="truncate text-sm">{l.descricao}</span>
              <span className="text-xs text-muted-foreground">
                {formatarData(l.data)} · {l.categoriaNome}
                {atrasado && <span className="font-medium text-destructive"> · atrasado</span>}
              </span>
            </div>
            <span className="text-sm font-medium tabular-nums">
              {l.tipo === "receita" ? "+" : "−"} {formatarBRL(l.valor)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
