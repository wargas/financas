"use client";

import { useState, useTransition } from "react";
import { Check, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { verComprasDaFatura } from "@/lib/faturas/actions";
import type { ComprasDaFatura } from "@financas/core/faturas/despezzas";
import { formatarCompetencia } from "@financas/core/datas";
import { formatarBRL } from "@financas/core/format";
import { cn } from "@/lib/utils";

const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/**
 * Compras da fatura no Despezzas, consultadas na hora quando o usuário pede (a API
 * limita as requisições), marcando as que já estão ligadas a um lançamento do app.
 */
export function ComprasNoDespezzas({
  cartaoId,
  mes,
}: {
  cartaoId: string;
  /** YYYY-MM do vencimento. */
  mes: string;
}) {
  const [dados, setDados] = useState<ComprasDaFatura | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, startTransition] = useTransition();

  function consultar() {
    setErro(null);
    startTransition(async () => {
      const r = await verComprasDaFatura(cartaoId, mes);
      if (r.ok) setDados(r.dados);
      else setErro(r.erro);
    });
  }

  return (
    <section
      aria-labelledby="compras-despezzas"
      className="flex flex-col gap-2"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id="compras-despezzas" className="text-sm font-semibold">
          Compras no Despezzas
          {dados && (
            <span className="font-normal text-muted-foreground">
              {" "}
              ({dados.compras.length})
            </span>
          )}
        </h2>
        <Button
          size="sm"
          variant="outline"
          onClick={consultar}
          disabled={pendente}
        >
          {pendente ? <Loader2 className="animate-spin" /> : <RefreshCw />}
          {dados ? "Consultar de novo" : "Consultar"}
        </Button>
      </div>
      {erro ? (
        <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {erro}
        </p>
      ) : !dados ? (
        <p className="text-sm text-muted-foreground">
          Consulte para comparar com as compras que o Despezzas tem nesta
          fatura.
        </p>
      ) : (
        <Lista dados={dados} mes={mes} atualizando={pendente} />
      )}
    </section>
  );
}

function Lista({
  dados: { compras, pagamentos },
  mes,
  atualizando,
}: {
  dados: ComprasDaFatura;
  mes: string;
  atualizando: boolean;
}) {
  if (!compras.length)
    return (
      <p className="text-sm text-muted-foreground">
        Nenhuma compra nesta fatura no Despezzas.
      </p>
    );
  const soma = compras.reduce((s, c) => s + c.valor, 0);
  const foraDoApp = compras.filter((c) => !c.noApp).length;
  return (
    <Card className={cn("py-0", atualizando && "opacity-60")}>
      <table className="w-full text-sm">
        <caption className="sr-only">Compras da fatura no Despezzas</caption>
        <thead className="text-left text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="py-2 pr-3 pl-4 font-medium">
              Data
            </th>
            <th scope="col" className="py-2 pr-3 font-medium">
              Compra
            </th>
            <th scope="col" className="py-2 pr-3 font-medium">
              No app
            </th>
            <th scope="col" className="py-2 pr-4 text-right font-medium">
              Valor
            </th>
          </tr>
        </thead>
        <tbody>
          {compras.map((c) => (
            <tr key={c.id} className="border-t align-top">
              <td className="py-1.5 pr-3 pl-4 text-muted-foreground tabular-nums">
                {diaMes(c.data)}
              </td>
              <td className="py-1.5 pr-3">
                <p className="break-words">{c.titulo}</p>
                {c.categoria && (
                  <p className="text-xs text-muted-foreground">{c.categoria}</p>
                )}
              </td>
              <td className="py-1.5 pr-3 text-xs whitespace-nowrap">
                {!c.noApp ? (
                  <span className="text-muted-foreground">—</span>
                ) : c.noApp.faturas.includes(mes) ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                    <Check className="size-3.5" aria-hidden /> nesta fatura
                  </span>
                ) : (
                  <span className="text-amber-700 dark:text-amber-400">
                    {c.noApp.faturas.length
                      ? `na fatura de ${c.noApp.faturas.map(formatarCompetencia).join(", ")}`
                      : "sem fatura"}
                  </span>
                )}
              </td>
              <td className="py-1.5 pr-4 text-right whitespace-nowrap">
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
        <tfoot>
          <tr className="border-t font-semibold">
            <td className="py-2 pl-4" colSpan={3}>
              Soma das compras
            </td>
            <td className="py-2 pr-4 text-right tabular-nums">
              {formatarBRL(soma)}
            </td>
          </tr>
          {pagamentos > 0 && (
            <tr className="text-muted-foreground">
              <td className="pb-2 pl-4" colSpan={3}>
                Pagamentos lançados no cartão
              </td>
              <td className="pr-4 pb-2 text-right tabular-nums">
                {formatarBRL(pagamentos)}
              </td>
            </tr>
          )}
        </tfoot>
      </table>
      {foraDoApp > 0 && (
        <p className="border-t px-4 py-2 text-xs text-muted-foreground">
          {foraDoApp}{" "}
          {foraDoApp === 1
            ? "compra não está ligada"
            : "compras não estão ligadas"}{" "}
          a um lançamento do app (importe ou concilie em Lançamentos). Compras
          parceladas importadas à vista aparecem aqui sem ligação.
        </p>
      )}
    </Card>
  );
}
