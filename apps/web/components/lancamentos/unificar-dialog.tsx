"use client";

import { useState, useTransition } from "react";
import { CloudDownload, Loader2, Merge } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatarCompetencia, formatarData } from "@financas/core/datas";
import { formatarBRL } from "@financas/core/format";
import { unificarLancamentos } from "@/lib/lancamentos/actions";
import type { LancamentoLinha } from "@financas/core/lancamentos/tipos";
import { cn } from "@/lib/utils";

/** Sugere manter o importado (é o que a importação reconhece); senão o mais antigo. */
function sugerido(lista: LancamentoLinha[]) {
  return (
    lista.find((l) => l.importado) ?? [...lista].sort((a, b) => a.id - b.id)[0]
  ).id;
}

/**
 * Modal para unificar lançamentos duplicados: escolhe qual fica; os outros são
 * excluídos e passam tags, observações e vínculo de importação para ele.
 */
export function UnificarDialog({
  lancamentos,
  aberto,
  onAbertoChange,
  onUnificado,
}: {
  lancamentos: LancamentoLinha[];
  aberto: boolean;
  onAbertoChange: (aberto: boolean) => void;
  onUnificado: () => void;
}) {
  const [escolhido, setEscolhido] = useState<number | null>(null);
  const [unificando, startUnificar] = useTransition();
  const principal =
    lancamentos.find((l) => l.id === escolhido) ??
    lancamentos.find((l) => l.id === sugerido(lancamentos))!;
  const tiposMisturados = new Set(lancamentos.map((l) => l.tipo)).size > 1;
  const valoresDiferentes = new Set(lancamentos.map((l) => l.valor)).size > 1;

  function abrir(v: boolean) {
    if (v) setEscolhido(null); // volta à sugestão a cada abertura
    onAbertoChange(v);
  }

  function unificar() {
    startUnificar(async () => {
      const r = await unificarLancamentos(
        principal.id,
        lancamentos.map((l) => l.id),
      );
      if (!r.ok) return void toast.error(r.erro);
      toast.success(`Lançamentos unificados em "${principal.descricao}"`, {
        description: `${r.dados.removidos} ${r.dados.removidos === 1 ? "duplicado excluído" : "duplicados excluídos"}`,
      });
      onAbertoChange(false);
      onUnificado();
    });
  }

  return (
    <Dialog open={aberto} onOpenChange={abrir}>
      <DialogContent className="flex max-h-[85svh] flex-col sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Unificar {lancamentos.length} lançamentos</DialogTitle>
          <DialogDescription>
            Escolha o lançamento que fica, com a data, a categoria e o valor
            dele. Os outros são excluídos; as tags e observações deles passam
            para o escolhido, e a importação do Despezzas não os traz de novo.
          </DialogDescription>
        </DialogHeader>

        {tiposMisturados ? (
          <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            A seleção mistura receitas e despesas. Selecione só lançamentos do
            mesmo tipo.
          </p>
        ) : (
          <div
            className="-mx-1 flex flex-col gap-1.5 overflow-y-auto px-1"
            role="radiogroup"
            aria-label="Lançamento que fica"
          >
            {lancamentos.map((l) => {
              const marcado = l.id === principal.id;
              return (
                <button
                  key={l.id}
                  type="button"
                  role="radio"
                  aria-checked={marcado}
                  onClick={() => setEscolhido(l.id)}
                  className={cn(
                    "flex items-start gap-3 rounded-xl border px-3 py-2 text-left text-sm transition-colors hover:bg-muted/50",
                    marcado && "border-primary bg-primary/5 hover:bg-primary/5",
                  )}
                >
                  <span
                    className={cn(
                      "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border",
                      marcado && "border-primary",
                    )}
                  >
                    {marcado && (
                      <span className="size-2 rounded-full bg-primary" />
                    )}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex items-start justify-between gap-2">
                      <span className="min-w-0 font-medium break-words">
                        {l.descricao}
                        {l.importado && (
                          <CloudDownload
                            aria-label="Importado do Despezzas"
                            className="ml-1.5 inline size-3.5 align-[-2px] text-muted-foreground"
                          >
                            <title>Importado do Despezzas</title>
                          </CloudDownload>
                        )}
                      </span>
                      <span className="shrink-0 tabular-nums">
                        {formatarBRL(l.valor)}
                      </span>
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {formatarData(l.data)} · {l.categoriaNome}
                      {l.competencia !== l.data.slice(0, 7) &&
                        ` · comp. ${formatarCompetencia(l.competencia)}`}
                      {" · "}
                      {l.pago
                        ? l.tipo === "receita"
                          ? "recebido"
                          : "pago"
                        : "pendente"}
                    </span>
                    {(l.tags.length > 0 || l.observacao || l.semEfeito) && (
                      <span className="flex flex-wrap gap-1 pt-0.5">
                        {l.semEfeito && (
                          <Badge
                            variant="outline"
                            className="border-dashed font-normal text-muted-foreground"
                          >
                            sem efeito
                          </Badge>
                        )}
                        {l.tags.map((t) => (
                          <Badge
                            key={t}
                            variant="secondary"
                            className="font-normal"
                          >
                            {t}
                          </Badge>
                        ))}
                        {l.observacao && (
                          <Badge
                            variant="outline"
                            className="font-normal"
                            title={l.observacao}
                          >
                            com observação
                          </Badge>
                        )}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {!tiposMisturados && valoresDiferentes && (
          <p className="text-xs text-muted-foreground">
            Os valores são diferentes: o lançamento unificado fica com{" "}
            <strong className="text-foreground">
              {formatarBRL(principal.valor)}
            </strong>
            .
          </p>
        )}

        <DialogFooter>
          <DialogClose render={<Button variant="outline">Cancelar</Button>} />
          <Button onClick={unificar} disabled={tiposMisturados || unificando}>
            {unificando ? <Loader2 className="animate-spin" /> : <Merge />}
            Unificar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
