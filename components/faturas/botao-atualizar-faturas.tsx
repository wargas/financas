"use client";

import { useTransition } from "react";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { atualizarFaturas } from "@/lib/faturas/actions";
import { cn } from "@/lib/utils";

/** Consulta de novo no Despezzas os cartões e as faturas recentes (o resto vem do que está guardado). */
export function BotaoAtualizarFaturas() {
  const [pendente, startTransition] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pendente}
      title="Consulta os cartões e as faturas recentes no Despezzas e guarda o resultado"
      onClick={() =>
        startTransition(async () => {
          const r = await atualizarFaturas();
          if (!r.ok) toast.error(r.erro);
          else if (r.dados.erro)
            toast.warning("Algumas faturas não foram atualizadas", {
              description: r.dados.erro,
            });
          else toast.success("Cartões e faturas atualizados");
        })
      }
    >
      <RefreshCw className={cn(pendente && "animate-spin")} />
      {pendente ? "Atualizando…" : "Atualizar"}
    </Button>
  );
}
