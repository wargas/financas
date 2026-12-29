"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  LancamentoSheet,
  type LancamentoEmEdicao,
} from "@/components/lancamentos/lancamento-sheet";
import type { OpcaoCategoria } from "@financas/core/categorias/tipos";
import { formatarCompetencia } from "@financas/core/datas";
import { formatarBRL } from "@financas/core/format";
import { rotuloParcelas } from "@financas/core/faturas/ciclo";
import type { CompraNaFatura } from "@financas/core/faturas/compras";
import { MoverParcelas } from "./mover-parcelas";
import type { OrigemLancamento } from "@financas/core/lancamentos/tipos";
import { cn } from "@/lib/utils";

const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/**
 * Compras da fatura como estão no app. Clicar numa abre o lançamento para editar
 * (inclusive mudar de fatura); "Nova compra" já vem com o cartão e a fatura.
 * "Só pagas" mostra e soma apenas as compras marcadas como pagas.
 */
export function ComprasNoApp({
  compras,
  cartaoId,
  mes,
  categorias,
  tagsExistentes,
  origens,
  dataPadrao,
}: {
  compras: CompraNaFatura[];
  cartaoId: string;
  /** YYYY-MM do vencimento. */
  mes: string;
  categorias: OpcaoCategoria[];
  tagsExistentes: string[];
  origens: OrigemLancamento[];
  dataPadrao: string;
}) {
  const [editando, setEditando] = useState<LancamentoEmEdicao | undefined>();
  const [soPagas, setSoPagas] = useState(false);
  const pagas = compras.filter((c) => c.pago).length;
  const visiveis = soPagas ? compras.filter((c) => c.pago) : compras;
  const contam = visiveis.filter((c) => !c.semEfeito);
  const soma = contam.reduce((s, c) => s + c.naFatura.valor, 0);

  return (
    <section aria-labelledby="compras-no-app" className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h2 id="compras-no-app" className="text-sm font-semibold">
          Compras no app{" "}
          <span className="font-normal text-muted-foreground">
            ({soPagas ? `${pagas} de ${compras.length}` : compras.length})
          </span>
        </h2>
        <Label className="mr-auto ml-2 flex items-center gap-2 text-xs font-normal text-muted-foreground">
          <Switch
            size="sm"
            checked={soPagas}
            onCheckedChange={setSoPagas}
            disabled={!compras.length}
          />
          Só pagas ({pagas})
        </Label>
        <Button
          size="sm"
          onClick={() =>
            setEditando({
              tipo: "despesa",
              formaPagamento: "cartao",
              origemId: cartaoId,
              faturas: [mes],
              pago: true,
            })
          }
        >
          <Plus /> Nova compra
        </Button>
      </div>
      <Card className="py-0">
        {visiveis.length ? (
          <table className="w-full text-sm">
            <caption className="sr-only">
              Compras da fatura de {formatarCompetencia(mes)} no app
            </caption>
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="py-2 pr-3 pl-4 font-medium">
                  Data
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  Compra
                </th>
                <th scope="col" className="py-2 pr-4 text-right font-medium">
                  Valor
                </th>
              </tr>
            </thead>
            <tbody>
              {visiveis.map((c) => (
                <tr
                  key={c.id}
                  className={cn(
                    "cursor-pointer border-t align-top hover:bg-muted/50",
                    c.semEfeito && "text-muted-foreground",
                  )}
                  onClick={() => setEditando(c)}
                >
                  <td className="py-1.5 pr-3 pl-4 text-muted-foreground tabular-nums">
                    {diaMes(c.data)}
                  </td>
                  <td className="py-1.5 pr-3">
                    <button
                      type="button"
                      className="text-left break-words hover:underline focus-visible:underline focus-visible:outline-none"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditando(c);
                      }}
                    >
                      {c.descricao}
                    </button>
                    <p className="text-xs text-muted-foreground">
                      {c.categoriaNome}
                      {c.semEfeito && " · sem efeito (fora da soma)"}
                      {!c.pago && " · não paga"}
                    </p>
                  </td>
                  <td className="py-1.5 pr-4 text-right whitespace-nowrap">
                    <p
                      className={cn(
                        "tabular-nums",
                        c.tipo === "receita" &&
                          "text-emerald-700 dark:text-emerald-400",
                      )}
                    >
                      {formatarBRL(c.naFatura.valor)}
                    </p>
                    {c.naFatura.totalParcelas > 1 ? (
                      <>
                        <p className="text-xs text-muted-foreground">
                          {rotuloParcelas(
                            c.naFatura.parcelas,
                            c.naFatura.totalParcelas,
                          )}{" "}
                          de {formatarBRL(c.valor)}
                        </p>
                      </>
                    ) : (
                      c.parcela &&
                      c.totalParcelas && (
                        <p className="text-xs text-muted-foreground">
                          parcela {c.parcela}/{c.totalParcelas}
                        </p>
                      )
                    )}
                    <MoverParcelas
                      compra={c}
                      mes={mes}
                      parcelas={c.naFatura.parcelas}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t font-semibold">
                <td className="py-2 pl-4" colSpan={2}>
                  {soPagas ? "Soma das compras pagas" : "Soma das compras"}
                </td>
                <td className="py-2 pr-4 text-right tabular-nums">
                  {formatarBRL(soma)}
                </td>
              </tr>
            </tfoot>
          </table>
        ) : soPagas ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">
            Nenhuma compra paga nesta fatura.
          </p>
        ) : (
          <p className="px-4 py-6 text-sm text-muted-foreground">
            Nenhuma compra no app nesta fatura. Cadastre uma em Nova compra, ou
            escolha esta fatura num lançamento no cartão.
          </p>
        )}
      </Card>
      <LancamentoSheet
        lancamento={editando}
        categorias={categorias}
        tagsExistentes={tagsExistentes}
        origens={origens}
        dataPadrao={dataPadrao}
        onClose={() => setEditando(undefined)}
      />
    </section>
  );
}
