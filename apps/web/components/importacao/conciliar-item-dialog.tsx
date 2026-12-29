"use client";

import { useState, useTransition } from "react";
import { CircleCheck, Loader2, PenLine } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatarData } from "@financas/core/datas";
import { formatarBRL } from "@financas/core/format";
import { conciliarLancamento } from "@/lib/importacao/actions";
import type { ItemImportacao } from "@financas/core/importacao/tipos";
import { cn } from "@/lib/utils";

const distancia = (dias: number) =>
  dias === 0
    ? "mesma data"
    : `${Math.abs(dias)} ${Math.abs(dias) === 1 ? "dia" : "dias"} ${dias > 0 ? "depois" : "antes"}`;

/** Escolhe o lançamento manual que é este item do Despezzas e vincula os dois. */
export function ConciliarItemDialog({
  item,
  onClose,
  onConciliado,
}: {
  item: ItemImportacao | null;
  onClose: () => void;
  onConciliado: (item: ItemImportacao, lancamentoId: number) => void;
}) {
  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[85svh] flex-col sm:max-w-xl">
        {item && (
          <Conteudo
            key={item.chave}
            item={item}
            onClose={onClose}
            onConciliado={onConciliado}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function Conteudo({
  item,
  onClose,
  onConciliado,
}: {
  item: ItemImportacao;
  onClose: () => void;
  onConciliado: (item: ItemImportacao, lancamentoId: number) => void;
}) {
  const opcoes = item.conciliaveis;
  const [escolhido, setEscolhido] = useState<number | undefined>(
    opcoes.length === 1 ? opcoes[0].id : undefined,
  );
  const [salvando, startSalvar] = useTransition();

  function conciliar() {
    const o = opcoes.find((x) => x.id === escolhido);
    if (!o) return;
    startSalvar(async () => {
      const r = await conciliarLancamento({
        lancamentoId: o.id,
        chave: o.chave,
      });
      if (!r.ok) return void toast.error(r.erro);
      toast.success("Lançamento conciliado com o Despezzas", {
        description: `"${o.descricao}" ficou vinculado a esta transação${r.dados.pago && !o.pago ? " e marcado como pago" : ""}.`,
      });
      onConciliado(item, o.id);
    });
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Conciliar com um lançamento manual</DialogTitle>
        <DialogDescription>
          {item.titulo} · {formatarData(item.data)} ·{" "}
          {item.tipo === "receita" ? "+" : "−"} {formatarBRL(item.valor)}
          {item.origem && ` · ${item.origem}`}. Se você já lançou esta transação
          à mão, vincule em vez de importar: o lançamento mantém a descrição, a
          categoria e a data.
        </DialogDescription>
      </DialogHeader>

      <div className="-mx-6 min-h-0 flex-1 overflow-auto px-6">
        <div
          role="radiogroup"
          aria-label="Lançamentos manuais"
          className="grid gap-2"
        >
          {opcoes.map((o) => {
            const marcado = escolhido === o.id;
            return (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={marcado}
                onClick={() => setEscolhido(o.id)}
                className={cn(
                  "flex items-start gap-3 rounded-xl border p-3 text-left text-sm transition-colors hover:bg-muted/60",
                  marcado && "border-primary bg-primary/10 hover:bg-primary/10",
                )}
              >
                <PenLine
                  className={cn(
                    "mt-0.5 size-4 shrink-0",
                    marcado ? "text-primary" : "text-muted-foreground",
                  )}
                />
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="flex items-start justify-between gap-2">
                    <span className="min-w-0 font-medium break-words">
                      {o.descricao}
                    </span>
                    <span className="shrink-0 font-medium tabular-nums">
                      {formatarBRL(o.valor)}
                    </span>
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {formatarData(o.data)} ({distancia(o.dias)}) ·{" "}
                    {o.categoriaNome}
                  </span>
                  <span className="flex flex-wrap gap-1">
                    {o.aVista && (
                      <Badge variant="outline" className="font-normal">
                        total da compra parcelada
                      </Badge>
                    )}
                    <Badge
                      variant={o.pago ? "secondary" : "outline"}
                      className="font-normal"
                    >
                      {o.pago
                        ? item.tipo === "receita"
                          ? "recebido"
                          : "pago"
                        : "pendente"}
                    </Badge>
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Cancelar
        </Button>
        <Button onClick={conciliar} disabled={!escolhido || salvando}>
          {salvando ? <Loader2 className="animate-spin" /> : <CircleCheck />}
          Conciliar
        </Button>
      </DialogFooter>
    </>
  );
}
