"use client";

import { useEffect, useRef } from "react";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatarData } from "@/lib/datas";
import { formatarTaxa, tabelaParcelas } from "@/lib/emprestimos/calculo";
import type { Emprestimo } from "@/lib/emprestimos/tipos";
import { formatarBRL } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Tabela das parcelas de um empréstimo (Tabela Price). */
export function ParcelasDialog({
  emprestimo,
  hoje,
  onClose,
}: {
  emprestimo: Emprestimo | null;
  hoje: string;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!emprestimo} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[90svh] flex-col sm:max-w-5xl">
        {emprestimo && <Conteudo e={emprestimo} hoje={hoje} />}
      </DialogContent>
    </Dialog>
  );
}

function Conteudo({ e, hoje }: { e: Emprestimo; hoje: string }) {
  const linhas = tabelaParcelas({ ...e, taxa: e.taxaPercentual / 100 }, hoje);
  const comData = !!e.primeiraParcela;
  const proxima = linhas.find((l) => l.paga === false)?.numero;
  const total = (f: (l: (typeof linhas)[number]) => number) =>
    linhas.reduce((s, l) => s + f(l), 0);
  const emAberto = linhas.filter((l) => l.paga === false);

  // Abre rolado até a próxima parcela.
  const refProxima = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    refProxima.current?.scrollIntoView({ block: "center" });
  }, []);

  return (
    <>
      <DialogHeader>
        <DialogTitle>Parcelas · {e.descricao}</DialogTitle>
        <DialogDescription>
          {formatarBRL(e.valor)} em {e.prazo}× de {formatarBRL(e.parcela)} a{" "}
          {formatarTaxa(e.taxaPercentual / 100)} a.m. (Tabela Price).
          {comData &&
            " O valor atual é quanto a parcela custa se paga hoje, com o desconto dos juros até o vencimento."}
        </DialogDescription>
      </DialogHeader>

      <div className="-mx-6 min-h-0 flex-1 overflow-auto px-6">
        <table className="w-full min-w-[720px] text-sm tabular-nums">
          <thead className="sticky top-0 z-10 bg-popover text-xs text-muted-foreground">
            <tr className="border-b text-right [&>th]:px-2 [&>th]:py-2 [&>th]:font-medium">
              <th className="text-left">Nº</th>
              <th className="text-left">Vencimento</th>
              <th>Parcela</th>
              <th>Juros</th>
              <th>Amortização</th>
              <th>Saldo após pagar</th>
              <th>Valor atual</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr
                key={l.numero}
                ref={l.numero === proxima ? refProxima : undefined}
                className={cn(
                  "border-b text-right last:border-0 [&>td]:px-2 [&>td]:py-1.5",
                  l.paga && "text-muted-foreground",
                  l.numero === proxima && "bg-primary/10 font-medium",
                )}
              >
                <td className="text-left">{l.numero}</td>
                <td className="text-left">
                  {l.vencimento ? formatarData(l.vencimento) : "—"}
                  {l.numero === proxima && (
                    <Badge variant="outline" className="ml-2">
                      Próxima
                    </Badge>
                  )}
                </td>
                <td>{formatarBRL(l.parcela)}</td>
                <td>{formatarBRL(l.juros)}</td>
                <td>{formatarBRL(l.amortizacao)}</td>
                <td>{formatarBRL(Math.max(l.saldo, 0))}</td>
                <td>
                  {l.paga ? (
                    <Badge variant="secondary">Paga</Badge>
                  ) : l.valorAtual !== null ? (
                    formatarBRL(l.valorAtual)
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="sticky bottom-0 bg-popover text-xs font-medium">
            <tr className="border-t text-right [&>td]:px-2 [&>td]:py-2">
              <td className="text-left" colSpan={2}>
                Total
              </td>
              <td>{formatarBRL(total((l) => l.parcela))}</td>
              <td>{formatarBRL(total((l) => l.juros))}</td>
              <td>{formatarBRL(total((l) => l.amortizacao))}</td>
              <td />
              <td>
                {emAberto.length
                  ? formatarBRL(total((l) => l.valorAtual ?? 0))
                  : "—"}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      <p className="text-xs text-muted-foreground">
        {comData
          ? emAberto.length
            ? `${emAberto.length} ${emAberto.length === 1 ? "parcela em aberto" : "parcelas em aberto"}: quitar hoje custa ${formatarBRL(total((l) => l.valorAtual ?? 0))}. Parcelas com vencimento até hoje contam como pagas.`
            : "Todas as parcelas já venceram: empréstimo quitado."
          : "Informe o vencimento da 1ª parcela (em Editar) para ver as datas, as parcelas pagas e o valor atual de cada uma."}
      </p>
    </>
  );
}
