"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Consulta o Despezzas de novo, sem recarregar a página. */
export function BotaoAtualizar() {
  const router = useRouter();
  const [pendente, startTransition] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pendente}
      onClick={() => startTransition(() => router.refresh())}
    >
      <RefreshCw className={cn(pendente && "animate-spin")} />
      {pendente ? "Consultando…" : "Consultar de novo"}
    </Button>
  );
}
