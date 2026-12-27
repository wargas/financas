"use client";

import { useState, useTransition } from "react";
import { FastForward, Loader2 } from "lucide-react";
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
import { formatarCompetencia } from "@/lib/datas";
import { anteciparParcelas } from "@/lib/faturas/actions";
import { dividirValor } from "@/lib/faturas/ciclo";
import { formatarBRL } from "@/lib/format";

/**
 * Antecipa parcelas de uma compra para esta fatura (`mes`): lista as que estão em
 * faturas seguintes; começa com a última marcada.
 */
export function AnteciparParcelas({
  compra,
  mes,
}: {
  compra: { id: number; descricao: string; valor: number; faturas: string[] };
  /** YYYY-MM da fatura para onde vão. */
  mes: string;
}) {
  const partes = dividirValor(
    Math.round(compra.valor * 100),
    compra.faturas.length,
  );
  const depois = compra.faturas
    .map((fatura, i) => ({ parcela: i + 1, fatura, valor: partes[i] / 100 }))
    .filter((p) => p.fatura > mes);
  const [aberto, setAberto] = useState(false);
  const [marcadas, setMarcadas] = useState<number[]>([]);
  const [pendente, startTransition] = useTransition();
  if (!depois.length) return null;

  function abrir() {
    setMarcadas([depois.at(-1)!.parcela]);
    setAberto(true);
  }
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
      setAberto(false);
    });
  }
  const total = depois
    .filter((p) => marcadas.includes(p.parcela))
    .reduce((s, p) => s + p.valor, 0);

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          abrir();
        }}
        className="inline-flex items-center gap-1 rounded text-xs text-muted-foreground hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <FastForward className="size-3" aria-hidden /> Antecipar
      </button>
      <Dialog open={aberto} onOpenChange={setAberto}>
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
            <Button
              variant="outline"
              onClick={() => setAberto(false)}
              disabled={pendente}
            >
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
