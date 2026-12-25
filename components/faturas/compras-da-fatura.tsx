"use client";

import { useState, useTransition } from "react";
import { Loader2, ReceiptText } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { verComprasDaFatura } from "@/lib/faturas/actions";
import type { ComprasDaFatura } from "@/lib/faturas/despezzas";
import { formatarCompetencia } from "@/lib/datas";
import { formatarBRL } from "@/lib/format";
import { cn } from "@/lib/utils";

const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** Abre a lista de compras da fatura, consultada na hora no Despezzas. */
export function ComprasDaFaturaBotao({
  cartaoId,
  mes,
  cartao,
}: {
  cartaoId: string;
  mes: string;
  cartao: string;
}) {
  const [aberto, setAberto] = useState(false);
  const [dados, setDados] = useState<ComprasDaFatura | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, startTransition] = useTransition();
  const rotulo = `Ver as compras da fatura ${cartao}`;

  function abrir(novo: boolean) {
    setAberto(novo);
    if (!novo) return;
    // Consulta de novo a cada abertura: as compras da fatura aberta mudam.
    setErro(null);
    startTransition(async () => {
      const r = await verComprasDaFatura(cartaoId, mes);
      if (r.ok) setDados(r.dados);
      else setErro(r.erro);
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => abrir(true)}
        aria-label={rotulo}
        title={rotulo}
        className="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <ReceiptText className="size-3.5" />
      </button>
      <Dialog open={aberto} onOpenChange={abrir}>
        <DialogContent className="flex max-h-[85svh] flex-col sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>
              {cartao} · {formatarCompetencia(mes)}
            </DialogTitle>
            <DialogDescription>
              {dados?.fatura
                ? `Fecha em ${diaMes(dados.fatura.fechamento)}, vence em ${diaMes(dados.fatura.vencimento)} · ${dados.compras.length} ${dados.compras.length === 1 ? "lançamento" : "lançamentos"}`
                : "Compras da fatura no Despezzas"}
            </DialogDescription>
          </DialogHeader>
          {pendente && !dados ? (
            <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Consultando o
              Despezzas…
            </p>
          ) : erro ? (
            <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {erro}
            </p>
          ) : dados ? (
            <Lista dados={dados} atualizando={pendente} />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function Lista({
  dados: { fatura, compras, pagamentos },
  atualizando,
}: {
  dados: ComprasDaFatura;
  atualizando: boolean;
}) {
  if (!compras.length)
    return (
      <p className="py-6 text-sm text-muted-foreground">
        Nenhuma compra nesta fatura.
      </p>
    );
  const soma = compras.reduce((s, c) => s + c.valor, 0);
  // O total da fatura vem do banco; pode não bater com as compras que o Despezzas tem.
  const diferente = fatura && Math.abs(fatura.valor - soma) >= 0.05;
  return (
    <>
      <div
        className={cn(
          "-mx-6 min-h-0 flex-1 overflow-y-auto border-y px-6",
          atualizando && "opacity-60",
        )}
      >
        <table className="w-full text-sm">
          <caption className="sr-only">Compras da fatura</caption>
          <thead className="sticky top-0 bg-popover text-left text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="py-2 pr-3 font-medium">
                Data
              </th>
              <th scope="col" className="py-2 pr-3 font-medium">
                Compra
              </th>
              <th scope="col" className="py-2 text-right font-medium">
                Valor
              </th>
            </tr>
          </thead>
          <tbody>
            {compras.map((c) => (
              <tr key={c.id} className="border-t align-top">
                <td className="py-1.5 pr-3 text-muted-foreground tabular-nums">
                  {diaMes(c.data)}
                </td>
                <td className="py-1.5 pr-3">
                  <p className="break-words">{c.titulo}</p>
                  {c.categoria && (
                    <p className="text-xs text-muted-foreground">
                      {c.categoria}
                    </p>
                  )}
                </td>
                <td className="py-1.5 text-right whitespace-nowrap">
                  <p
                    className={cn(
                      "tabular-nums",
                      c.valor < 0 && "text-emerald-700 dark:text-emerald-400",
                    )}
                  >
                    {formatarBRL(c.valor)}
                  </p>
                  {c.parcela && (
                    <p className="text-xs text-muted-foreground">
                      parcela {c.parcela}
                    </p>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
        <dt className="font-medium">Soma das compras</dt>
        <dd className="text-right font-semibold tabular-nums">
          {formatarBRL(soma)}
        </dd>
        {fatura && (
          <>
            <dt className="text-muted-foreground">Valor da fatura</dt>
            <dd className="text-right tabular-nums">
              {formatarBRL(fatura.valor)}
            </dd>
          </>
        )}
        {pagamentos > 0 && (
          <>
            <dt className="text-muted-foreground">Pagamentos</dt>
            <dd className="text-right tabular-nums">
              {formatarBRL(pagamentos)}
            </dd>
          </>
        )}
      </dl>
      {diferente && (
        <p className="text-xs text-muted-foreground">
          O valor da fatura é o informado pelo banco e não bate com a soma das
          compras que o Despezzas tem.
        </p>
      )}
    </>
  );
}
