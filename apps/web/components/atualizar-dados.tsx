"use client";

import { RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/**
 * Busca de novo os dados da página no servidor sem recarregá-la: os Server
 * Components são renderizados outra vez e o estado da tela (filtros, rolagem,
 * linhas abertas) continua como está.
 */
export function AtualizarDados({ className }: { className?: string }) {
  const router = useRouter();
  const [atualizando, iniciar] = useTransition();

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            className={cn("text-muted-foreground", className)}
            aria-label="Atualizar dados"
            aria-busy={atualizando}
            disabled={atualizando}
            onClick={() => iniciar(() => router.refresh())}
          />
        }
      >
        <RefreshCw className={cn(atualizando && "animate-spin")} />
      </TooltipTrigger>
      <TooltipContent>
        {atualizando ? "Atualizando…" : "Atualizar dados"}
      </TooltipContent>
    </Tooltip>
  );
}
