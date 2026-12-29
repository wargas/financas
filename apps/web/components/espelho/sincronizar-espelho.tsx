"use client";

import { useEffect, useState, useTransition } from "react";
import { CircleAlert, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { haQuanto } from "@financas/core/contas";
import { lerEstadoEspelho, sincronizarAgora } from "@/lib/espelho/actions";
import type { EstadoEspelho } from "@financas/core/espelho/leitura";
import { cn } from "@/lib/utils";

/**
 * Quando o espelho do Despezzas foi atualizado e o botão para sincronizar agora.
 * Sem `estado`, busca a situação ao aparecer.
 */
export function SincronizarEspelho({
  estado: inicial,
  onSincronizado,
  className,
}: {
  estado?: EstadoEspelho | null;
  onSincronizado?: () => void;
  className?: string;
}) {
  const [estado, setEstado] = useState<EstadoEspelho | null | undefined>(
    inicial,
  );
  const [agora, setAgora] = useState(() => Date.now());
  const [pendente, startTransition] = useTransition();

  useEffect(() => {
    if (inicial !== undefined) return;
    let vivo = true;
    lerEstadoEspelho().then((r) => {
      if (vivo && r.ok) {
        setEstado(r.dados);
        setAgora(Date.now());
      }
    });
    return () => {
      vivo = false;
    };
  }, [inicial]);

  function sincronizar() {
    startTransition(async () => {
      const r = await sincronizarAgora();
      if (!r.ok) {
        toast.error(r.erro);
        return;
      }
      setEstado(r.dados);
      setAgora(Date.now());
      onSincronizado?.();
    });
  }

  let texto: React.ReactNode = null;
  if (estado?.sincronizadoEm)
    texto = (
      <span
        className={cn("hidden sm:inline", !estado.valido && "text-destructive")}
        title={
          estado.valido
            ? undefined
            : "O espelho está desatualizado: as telas consultam o Despezzas direto até a próxima sincronização."
        }
      >
        Sincronizado {haQuanto(estado.sincronizadoEm, agora)}
      </span>
    );
  else if (estado !== undefined)
    texto = <span className="hidden sm:inline">Ainda não sincronizado</span>;

  const falhou =
    !!estado?.erro && estado.tentadoEm > (estado.sincronizadoEm ?? "");

  return (
    <div
      className={cn(
        "flex items-center gap-2 text-xs text-muted-foreground",
        className,
      )}
    >
      {falhou && (
        <span
          role="img"
          aria-label={`A última sincronização falhou: ${estado.erro}`}
          title={`A última sincronização falhou: ${estado.erro}`}
        >
          <CircleAlert className="size-3.5 text-destructive" />
        </span>
      )}
      {texto}
      <Button
        variant="outline"
        size="sm"
        disabled={pendente}
        onClick={sincronizar}
      >
        <RefreshCw className={cn(pendente && "animate-spin")} />
        {pendente ? "Sincronizando…" : "Sincronizar agora"}
      </Button>
    </div>
  );
}
