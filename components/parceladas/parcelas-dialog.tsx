"use client";

import { useTransition } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Circle,
  CircleCheck,
  Undo2,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  chaveMes,
  deslocarMes,
  formatarCompetencia,
  lerMes,
} from "@/lib/datas";
import { formatarBRL } from "@/lib/format";
import {
  marcarParcelaPaga,
  moverParcela,
  restaurarParcela,
} from "@/lib/parceladas/actions";
import { parcelasDa } from "@/lib/parceladas/calculo";
import { MAX_DESLOCAMENTO, type CompraParcelada } from "@/lib/parceladas/tipos";
import { cn } from "@/lib/utils";

/**
 * Lista as parcelas da compra: permite levar cada uma para outro mês e marcar
 * como paga.
 */
export function ParcelasDialog({
  compra,
  hoje,
  onClose,
}: {
  /** `null` = fechado. */
  compra: CompraParcelada | null;
  hoje: string;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!compra} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[85svh] flex-col sm:max-w-lg">
        {compra && <Lista compra={compra} hoje={hoje} />}
      </DialogContent>
    </Dialog>
  );
}

function Lista({ compra: c, hoje }: { compra: CompraParcelada; hoje: string }) {
  const [pendente, startTransition] = useTransition();
  const mesAtual = hoje.slice(0, 7);
  const parcelas = parcelasDa(
    c.primeiraParcela,
    c.quantidade,
    c.ajustes,
    c.marcadas,
  );
  const movidas = parcelas.filter((p) => p.deslocamento).length;
  const original = (n: number) =>
    chaveMes(deslocarMes(lerMes(c.primeiraParcela), n - 1));

  function mover(numero: number, meses: -1 | 1, destino: string) {
    startTransition(async () => {
      const r = await moverParcela({ compraId: c.id, parcela: numero, meses });
      if (!r.ok) return void toast.error(r.erro);
      toast.success(
        `Parcela ${numero}/${c.quantidade} na fatura de ${formatarCompetencia(destino)}`,
      );
    });
  }

  function marcar(numero: number, paga: boolean) {
    startTransition(async () => {
      const r = await marcarParcelaPaga({
        compraId: c.id,
        parcela: numero,
        paga,
      });
      if (!r.ok) return void toast.error(r.erro);
      toast.success(
        `Parcela ${numero}/${c.quantidade} ${paga ? "marcada como paga" : "desmarcada"}`,
      );
    });
  }

  function restaurar(numero: number) {
    startTransition(async () => {
      const r = await restaurarParcela({ compraId: c.id, parcela: numero });
      if (!r.ok) return void toast.error(r.erro);
      toast.success(
        `Parcela ${numero}/${c.quantidade} de volta a ${formatarCompetencia(original(numero))}`,
      );
    });
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Parcelas de {c.descricao}</DialogTitle>
        <DialogDescription>
          {c.quantidade}x de {formatarBRL(c.valorParcela)} no {c.cartao.nome}.
          Use as setas para levar uma parcela à fatura do mês anterior ou do
          seguinte, e o círculo para marcar como paga (as de meses anteriores já
          contam como pagas).
          {movidas > 0 &&
            ` ${movidas} ${movidas === 1 ? "parcela está" : "parcelas estão"} fora do mês original.`}
        </DialogDescription>
      </DialogHeader>
      <ul
        className="-mx-1 min-h-0 flex-1 divide-y overflow-y-auto px-1"
        aria-label="Parcelas"
      >
        {parcelas.map((p) => {
          const anterior = chaveMes(deslocarMes(lerMes(p.mes), -1));
          const seguinte = chaveMes(deslocarMes(lerMes(p.mes), 1));
          const passada = p.mes < mesAtual;
          return (
            <li
              key={p.numero}
              className={cn(
                "flex items-center gap-2 py-2 text-sm",
                (passada || p.marcada) && "text-muted-foreground",
              )}
            >
              <span className="w-14 shrink-0 tabular-nums">
                {p.numero}/{c.quantidade}
              </span>
              <span className="min-w-0 flex-1">
                <span className="tabular-nums">
                  {formatarCompetencia(p.mes)}
                </span>
                {p.mes === mesAtual && (
                  <Badge variant="secondary" className="ml-2">
                    este mês
                  </Badge>
                )}
                {(passada || p.marcada) && (
                  <Badge variant="outline" className="ml-2">
                    paga
                  </Badge>
                )}
                {p.deslocamento !== 0 && (
                  <span className="block text-xs text-muted-foreground">
                    Original: {formatarCompetencia(original(p.numero))}
                  </span>
                )}
              </span>
              <div className="flex shrink-0 items-center gap-1">
                {!passada && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    title={
                      p.marcada ? "Desmarcar como paga" : "Marcar como paga"
                    }
                    aria-label={`Parcela ${p.numero} paga`}
                    aria-pressed={p.marcada}
                    disabled={pendente}
                    onClick={() => marcar(p.numero, !p.marcada)}
                  >
                    {p.marcada ? (
                      <CircleCheck className="text-primary" />
                    ) : (
                      <Circle className="text-muted-foreground" />
                    )}
                  </Button>
                )}
                {p.deslocamento !== 0 && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    title="Voltar ao mês original"
                    aria-label={`Voltar a parcela ${p.numero} ao mês original`}
                    disabled={pendente}
                    onClick={() => restaurar(p.numero)}
                  >
                    <Undo2 />
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="icon-sm"
                  title={`Para ${formatarCompetencia(anterior)}`}
                  aria-label={`Levar a parcela ${p.numero} para ${formatarCompetencia(anterior)}`}
                  disabled={pendente || p.deslocamento <= -MAX_DESLOCAMENTO}
                  onClick={() => mover(p.numero, -1, anterior)}
                >
                  <ChevronLeft />
                </Button>
                <Button
                  variant="outline"
                  size="icon-sm"
                  title={`Para ${formatarCompetencia(seguinte)}`}
                  aria-label={`Levar a parcela ${p.numero} para ${formatarCompetencia(seguinte)}`}
                  disabled={pendente || p.deslocamento >= MAX_DESLOCAMENTO}
                  onClick={() => mover(p.numero, 1, seguinte)}
                >
                  <ChevronRight />
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
