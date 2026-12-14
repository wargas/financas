"use client";

import { useTransition } from "react";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { atualizarFaturas } from "@/lib/faturas/actions";
import { cn } from "@/lib/utils";

/** Consulta de novo no Despezzas as faturas do ano exibido (o resto vem do que está guardado). */
export function BotaoAtualizarFaturas({ ano }: { ano: number }) {
  const [pendente, startTransition] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pendente}
      title={`Consulta as faturas de ${ano} no Despezzas e guarda o resultado`}
      onClick={() =>
        startTransition(async () => {
          const r = await atualizarFaturas(ano);
          if (!r.ok) toast.error(r.erro);
          else if (r.dados.erro)
            toast.warning("Algumas faturas não foram atualizadas", {
              description: r.dados.erro,
            });
          else toast.success(`Faturas de ${ano} atualizadas`);
        })
      }
    >
      <RefreshCw className={cn(pendente && "animate-spin")} />
      {pendente ? "Atualizando…" : "Atualizar"}
    </Button>
  );
}
