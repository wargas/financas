"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatarCompetencia } from "@financas/core/datas";
import { anteciparParcelas } from "@/lib/faturas/actions";
import { dividirValor } from "@financas/core/faturas/ciclo";
import { formatarBRL } from "@financas/core/format";

/** Parcelas da compra em faturas depois de `mes`, com o valor de cada uma. */
export function parcelasDepois(
  compra: { valor: number; faturas: string[] },
  mes: string,
) {
  const partes = dividirValor(
    Math.round(compra.valor * 100),
    compra.faturas.length,
  );
  return compra.faturas
    .map((fatura, i) => ({ parcela: i + 1, fatura, valor: partes[i] / 100 }))
    .filter((p) => p.fatura > mes);
}

/**
 * Janela para antecipar parcelas de uma compra para esta fatura (`mes`): lista as
 * que estão em faturas seguintes; começa com a última marcada. Aberta enquanto
 * montada (quem usa a monta ao escolher "Antecipar" e a tira em `onClose`).
 */
export function AnteciparParcelas({
  compra,
  mes,
  onClose,
}: {
  compra: { id: number; descricao: string; valor: number; faturas: string[] };
  /** YYYY-MM da fatura para onde vão. */
  mes: string;
  onClose: () => void;
}) {
  const depois = parcelasDepois(compra, mes);
  const [marcadas, setMarcadas] = useState<number[]>(
    depois.length ? [depois.at(-1)!.parcela] : [],
  );
  const [pendente, startTransition] = useTransition();
  function alternar(p: number, sim: boolean) {
    setMarcadas((m) =>
      sim ? [...m, p].sort((a, b) => a - b) : m.filter((x) => x !== p),
    );
  }
  function antecipar() {
    startTransition(async () => {
      const r = await anteciparParcelas(compra.id, marcadas, mes);
      if (!r.ok) return void toast.error(r.erro);
      toast.success(
        `${marcadas.length} ${marcadas.length === 1 ? "parcela antecipada" : "parcelas antecipadas"} para ${formatarCompetencia(mes)}`,
      );
      onClose();
    });
  }
  const total = depois
    .filter((p) => marcadas.includes(p.parcela))
    .reduce((s, p) => s + p.valor, 0);

  return (
    <>
      <Dialog open onOpenChange={(o) => !o && onClose()}>
        <DialogContent
          className="sm:max-w-md"
          onClick={(e) => e.stopPropagation()}
        >
          <DialogHeader>
            <DialogTitle>Antecipar parcelas</DialogTitle>
            <DialogDescription>
              {compra.descricao}: escolha as parcelas que passam a entrar na
              fatura de {formatarCompetencia(mes)}.
            </DialogDescription>
          </DialogHeader>
          <ul className="flex max-h-72 flex-col gap-1 overflow-y-auto">
            {depois.map((p) => (
              <li key={p.parcela}>
                <label className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-muted">
                  <Checkbox
                    checked={marcadas.includes(p.parcela)}
                    onCheckedChange={(v) => alternar(p.parcela, v === true)}
                  />
                  <span className="flex-1">
                    Parcela {p.parcela}/{compra.faturas.length}
                    <span className="text-muted-foreground">
                      {" "}
                      · fatura de {formatarCompetencia(p.fatura)}
                    </span>
                  </span>
                  <span className="tabular-nums">{formatarBRL(p.valor)}</span>
                </label>
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button variant="outline" onClick={onClose} disabled={pendente}>
              Cancelar
            </Button>
            <Button onClick={antecipar} disabled={pendente || !marcadas.length}>
              {pendente && <Loader2 className="animate-spin" />}
              Antecipar {formatarBRL(total)}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
